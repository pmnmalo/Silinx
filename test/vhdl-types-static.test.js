// The values of VHDL's choices (#10242, core/vhdl-types-static.js): a case's choice that is a signal, a variable or a loop's
// parameter, and the choice of an aggregate with others outside the range it is given to, are errors at their line, in
// every design check; a computed one in a with … select and a package's
// deferred constant in a case's, which XST builds wrong, are warnings; what is legal, and what XST takes, has nothing said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkVhdlTypes } from '../core/vhdl-types.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { hintFor } from '../core/hints.js';

const IEEE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;';
const design = (body, decl = '', { generic = '', before = '' } = {}) => `${before}${IEEE}
entity t is ${generic} port (s, k : in std_logic_vector(1 downto 0); w : in std_logic_vector(3 downto 0); n : in integer range 0 to 3; e, f : in std_logic; y : out std_logic; q : out std_logic_vector(7 downto 0)); end t;
architecture rtl of t is ${decl}
begin
  ${body}
end rtl;
`;
const said = (text, standard = '93') => checkVhdlTypes([{ path: 't.vhd', text }], { standard }).findings.map(f => `${f.line} ${f.severity} ${f.rule} ${f.message}`);
const both = text => { const [a, b] = ['93', '2008'].map(std => said(text, std)); assert.deepEqual(a, b, 'the same in both standards'); return a; };
const caseOn = (sel, choice, vars = '') => `process (all_in) ${vars} begin case ${sel} is when ${choice} => y <= e; when others => y <= f; end case; end process;`.replace('all_in', 's, k, w, n, e, f');
const STATIC = (what, choice, sel = 's') => [`5 error choice-static A choice is a constant value, and ${what}: compare it with an if, as in if ${sel} = ${choice} then.`];

test('a choice that is a signal, a variable or a loop\'s parameter is an error', () => {
  assert.deepEqual(both(design(caseOn('s', 'k'))), STATIC('k is a signal', 'k'), 'a port');
  assert.deepEqual(both(design(caseOn('s', 'g'), 'signal g : std_logic_vector(1 downto 0);')), STATIC('g is a signal', 'g'));
  assert.deepEqual(both(design(caseOn('s', 'w(1 downto 0)'))), STATIC('w is a signal', 'w(1 downto 0)'), 'a slice');
  assert.deepEqual(both(design(caseOn('s', '"00" | k'))), STATIC('k is a signal', 'k'), 'one of two choices');
  assert.deepEqual(both(design(caseOn('n', 'v', 'variable v : integer range 0 to 3;'))), STATIC('v is a variable', 'v', 'n'));
  assert.deepEqual(both(design(caseOn('n', 'v + 1', 'variable v : integer range 0 to 3;'))), STATIC('v is a variable', 'v + 1', 'n'), 'in an expression');
  assert.deepEqual(both(design(caseOn('n', 'to_integer(unsigned(k))'))), STATIC('k is a signal', 'to_integer(unsigned(k))', 'n'), 'a call\'s argument');
  assert.deepEqual(both(design(caseOn('n', '0 to v', 'variable v : integer range 0 to 3;'))),
    ['5 error choice-static A choice is a constant value, and v is a variable: compare it with an if, as in if n >= … then.'], 'a range\'s bound');
  assert.deepEqual(both(design('process (n, e) begin y <= f; for i in 0 to 1 loop case n is when i => y <= e; when others => null; end case; end loop; end process;')),
    STATIC("i is a loop's parameter", 'i', 'n'));
  assert.deepEqual(both(design('with s select y <= e when k, f when others;')), STATIC('k is a signal', 'k'), 'a selected assignment');
  // (a package's signal, by its whole name)
  const before = `${IEEE} package p is signal g : std_logic_vector(1 downto 0); end p;\n`;
  assert.deepEqual(both(design(caseOn('s', 'work.p.g'), '', { before })), ['6 error choice-static A choice is a constant value, and work.p.g is a signal: compare it with an if, as in if s = work.p.g then.']);
});

test('a constant choice, and one that XST takes, has nothing said', () => {
  const G = { generic: 'generic (g : integer := 1; gv : std_logic_vector(1 downto 0) := "01");' };
  for (const [sel, choice, decl] of [
    ['s', '"01"'], ['n', '1'], ['n', '0 to 1'], ['s', 'c', 'constant c : std_logic_vector(1 downto 0) := "01";'],
    ['n', "k'length"], ['n', "k'low"], ['n', "k'range"],   // (of the declaration, not of the value)
    ['n', 'g'], ['s', 'gv'], ['n', '0 to g'], ['n', 'c', 'constant c : integer := g + 1;'],
    ['s', 'std_logic_vector(to_unsigned(1, 2))'], ['n', 'c(0)', 'type a is array (0 to 1) of integer; constant c : a := (1, 2);'],
    ['st', 'k2', 'type t2 is (k1, k2); signal st : t2;'],
    ['n', 'k', 'constant k : integer := 1;'],   // (the architecture's, not the port of the same name)
  ]) assert.deepEqual(both(design(caseOn(sel, choice), decl, G)), [], choice);
  // (a generate's and a function's parameter)
  assert.deepEqual(both(design("g : for i in 0 to 1 generate process (n, e) begin case n is when i => q(i) <= e; when others => q(i) <= '0'; end case; end process; end generate;")), []);
  assert.deepEqual(both(design('y <= pick(n, 1, e, f);', 'function pick (a, b : integer; c, d : std_logic) return std_logic is begin case a is when b => return c; when others => return d; end case; end pick;')), []);
});

test('the choices that XST builds wrong are warnings: a computed one in a with … select, a package\'s deferred constant in a case\'s', () => {
  const G = { generic: 'generic (g : integer := 1; gv : std_logic_vector(1 downto 0) := "01");' };
  const LOST = w => [`5 warning choice-select ISE's XST loses the assignment of a with … select when a choice is neither a literal nor a constant with a literal, as ${w}: write one of the two.`];
  const sel = (on, choice) => `with ${on} select y <= e when ${choice}, f when others;`;
  // (each as measured on XST 14.7: its assignment lost)
  const ARRAY = 'type a is array (0 to 1) of integer; constant c : a := (1, 2);';
  for (const [on, choice, decl, at = choice] of [['n', 'g'], ['s', 'gv'], ['s', '"00" | gv', '', 'gv'], ['n', 'g + 1'], ['n', '0 to g'], ['n', 'c', 'constant c : integer := g;'], ['n', 'c', 'constant c : integer := g + 1;'],
    ['s', 'c', 'constant c : std_logic_vector(1 downto 0) := std_logic_vector(to_unsigned(1, 2));'], ['s', 'std_logic_vector(to_unsigned(1, 2))', '', 'to_unsigned(1, 2)'], ['n', 'c(0)', ARRAY], ['n', 'd', `${ARRAY} constant d : integer := c(1);`]])
    assert.deepEqual(both(design(sel(on, choice), decl, G)), LOST(at), `${choice} ${decl}`);
  // (a literal, or a constant with one; and what was not measured)
  for (const [on, choice, decl] of [['n', '1'], ['n', '0 to 1'], ['s', 'c', 'constant c : std_logic_vector(1 downto 0) := "01";'], ['n', 'g', 'constant g : integer := 1;'],   // (the architecture's g, not the generic)
    ['n', 'c', 'constant b : integer := 1; constant c : integer := b + 1;'], ['s', "c & '1'", "constant c : std_logic := '0';"], ['st', 'k1', 'type t2 is (k1, k2); signal st : t2;'], ['n', "k'length"]])
    assert.deepEqual(both(design(sel(on, choice), decl, G)), [], `${choice} ${decl}`);
  // (a generate's parameter: not measured)
  assert.deepEqual(both(design("i0 : for i in 0 to 1 generate with n select q(i) <= e when i, f when others; end generate;")), []);

  // (the constant's value in the package, `value`, or in its body; `inside`: the body's function's)
  const pkg = (value, inside = '') => ({ before: `package p is constant c : integer${value}; function f (n : integer) return integer; end p;
package body p is ${value ? '' : 'constant c : integer := 1; '}function f (n : integer) return integer is begin ${inside} return 0; end f; end p;\n` });
  const STOPS = w => [`7 warning choice-deferred ISE's XST stops at a choice with a constant whose value is in the package's body, ${w}: write a literal, or give the constant its literal in the package.`];
  for (const choice of ['work.p.c', 'work.p.c + 1', '0 to work.p.c']) assert.deepEqual(both(design(caseOn('n', choice), '', pkg(''))), STOPS('work.p.c'), choice);
  assert.deepEqual(both(design(sel('n', 'work.p.c'), '', pkg(''))), LOST('work.p.c').map(m => m.replace(/^5/, '7')), 'a with … select loses it');
  // (a constant made from it: XST stops at the constant, whatever the choice)
  assert.deepEqual(both(design(caseOn('n', 'd'), 'constant d : integer := work.p.c;', pkg(''))), []);
  assert.deepEqual(both(design(caseOn('n', 'c'), '', pkg('')).replace('entity t', 'use work.p.all; entity t')), STOPS('c'), 'by a use clause');
  assert.deepEqual(both(design(caseOn('n', 'work.p.c'), '', pkg(' := 1'))), [], 'its literal in the package');
  assert.deepEqual(both(design(caseOn('n', '1'), '', pkg('', 'case n is when c => return 1; when others => null; end case;'))), [], 'in the package\'s body, after its value');
  assert.deepEqual(both(design('y <= e when n = work.p.c else f;', '', pkg(''))), [], 'not a choice');
});

const OUT = (choice, range, of) => [`5 error choice-range Choice ${choice} is not in the range ${range} of ${of}: an aggregate with others takes the indexes of its target.`];
test('the choice of an aggregate with others outside its target is an error', () => {
  assert.deepEqual(both(design("q(3 downto 0) <= w; q(7 downto 4) <= (0 => e, others => '0');")), OUT('0', '7 downto 4', 'q(7 downto 4)'), 'the case of the issue');
  assert.deepEqual(both(design("q <= (9 => e, others => '0');")), OUT('9', '7 downto 0', 'q'));
  assert.deepEqual(both(design("q <= (8 downto 7 => e, others => '0');")), OUT('8 downto 7', '7 downto 0', 'q'), 'in part');
  assert.deepEqual(both(design("q <= (c => e, others => '0');", 'constant c : integer := 8;')), OUT('c, 8,', '7 downto 0', 'q'), 'a constant');
  assert.deepEqual(both(design("process (e) variable v : std_logic_vector(0 to 3); begin v := (4 | 1 => e, others => '0'); q <= v & v; end process;")), OUT('4', '0 to 3', 'v'), 'one of two choices, a variable');
  assert.deepEqual(both(design("q <= std_logic_vector(u);", "subtype byte is unsigned(7 downto 0); signal u : byte := (8 => '1', others => '0');")),
    ['3 error choice-range Choice 8 is not in the range 7 downto 0 of u: an aggregate with others takes the indexes of its target.'], 'a start value, a subtype\'s range');
  assert.deepEqual(both(design("q <= m(n);", "type mem is array (0 to 3) of std_logic_vector(7 downto 0); signal m : mem := (0 => (8 => '1', others => '0'), others => (others => '0'));")),
    ['3 error choice-range Choice 8 is not in the range 7 downto 0 of its target: an aggregate with others takes the indexes of its target.'], 'an element\'s');
  assert.deepEqual(both(design("r <= (b => (4 => e, others => '0')); q <= r.b & r.b;", 'type rec is record b : std_logic_vector(3 downto 0); end record; signal r : rec;')), OUT('4', '3 downto 0', 'its target'), 'a field\'s');
  assert.deepEqual(both(design("q <= nib'(4 => e, others => '0') & w;", 'subtype nib is std_logic_vector(3 downto 0);')), OUT('4', '3 downto 0', 'its target'), 'a qualified expression\'s');
});

test('an aggregate that is right, with its own range, or whose range is not known has nothing said', () => {
  const G = { generic: 'generic (g : integer := 4);' };
  for (const [body, decl] of [
    ["q <= (7 => e, 0 => f, others => '0');"], ["q <= (7 downto 6 => e, others => '0');"], ["q <= (others => '0');"],
    ['q(3 downto 0) <= w; q(7 downto 4) <= (0 => e, 1 => f, 2 => e, 3 => f);'],   // (no others: a range of its own, as long)
    ["q <= (8 to 7 => e, others => '0');"],   // (a null range chooses nothing)
    ["v <= (9 => e, others => '0'); q <= w & w;", 'signal v : std_logic_vector(g downto 0);'],
    ["q <= (g => e, others => '0');"],
    ["c : if g > 8 generate q <= (9 => e, others => '0'); end generate;"],   // (not in the design)
    ["q <= to_x(e);", "function to_x (a : std_logic) return std_logic_vector is variable r : std_logic_vector(7 downto 0); begin r := (7 => a, others => '0'); return r; end to_x;"],
    ["q <= w & w;", "type st is (a, b, c); type vec is array (st) of std_logic; signal x : vec := (b => '1', others => '0');"],
  ]) assert.deepEqual(both(design(body, decl, G)), [], body);
});

test('the design checks say them, once each, with their help; a comment silences one', () => {
  const run = (text, lint = false) => {
    const sources = [{ path: 't.vhd', lang: 'vhdl', text }], lib = compile(sources), d = elaborate(lib, 't');
    assert.deepEqual([...lib.errors, ...d.diags], [], 'the compiler itself takes them');
    return designChecks(lib, d, { sources, lint });
  };
  const text = design(`${caseOn('s', 'k')}\n  q <= (9 => e, others => '0');`);
  const found = run(text);
  assert.deepEqual(found.map(d => `${d.severity} ${d.line} ${d.check}`), ['error 5 static-choice', 'error 6 aggregate-range']);
  for (const d of found) { assert.equal(hintFor(d).id, d.check); assert.equal(hintFor({ message: d.message }).id, d.check); }
  assert.deepEqual(run(text.replace("others => '0');", "others => '0');   -- silinx: ignore aggregate-range")).map(d => d.check), ['static-choice']);
  // (the warnings: off with the design checks' others, silenced by a comment)
  const lost = design('with n select y <= e when g, f when others;\n  q <= w & w;', '', { generic: 'generic (g : integer := 1);' });
  const [w] = run(lost, true).filter(d => d.check === 'literal-choice');
  assert.equal(`${w.severity} ${w.line}`, 'warning 5'); assert.equal(hintFor(w).id, 'literal-choice'); assert.equal(hintFor({ message: w.message }).id, 'literal-choice');
  assert.deepEqual(run(lost), []);
  assert.deepEqual(run(lost.replace('others;', 'others;   -- silinx: ignore literal-choice'), true).filter(d => d.check === 'literal-choice'), []);
  assert.deepEqual(run(design(`${caseOn('s', '"01"')}\n  q <= (7 => e, others => '0');`)), [], 'the corrected design has none');
});
