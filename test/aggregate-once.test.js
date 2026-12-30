// A VHDL aggregate gives each element once (IEEE 1076-1993, 7.3.2; #11696): an index chosen twice is an error, as in ISE and GHDL, for a vector, an
// array, a record and a string. And one with named choices beside &, and the bounds of an empty range's: as GHDL 6.1 has them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designOf, same } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import { hdlText } from '../web/js/i18n-hdl.js';

const S = 'std_logic_vector', L = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
function messages(decl) {
  const lib = compile([{ path: 't.vhd', lang: 'vhdl', text: `${L}entity t is port (y : out std_logic); end;\narchitecture a of t is\n${decl}\nbegin y <= '1'; end;` }]);
  return [...lib.errors, ...elaborate(lib, 't').diags].map((m) => `${m.severity} ${m.line}: ${m.message}`);
}
const index = (i) => [`error 4: aggregate has two elements for index ${i}`];

test('#11696 an index chosen twice is an error', () => {
  for (const [decl, expected] of [
    [`constant k : ${S}(3 downto 0) := (3 => '1', 3 => '0', others => '1');`, index(3)],
    [`constant k : ${S}(3 downto 0) := (3 | 2 | 3 => '1', others => '0');`, index(3)],
    [`constant k : ${S}(3 downto 0) := (3 downto 1 => '1', 1 => '0', others => '1');`, index(1)],
    [`constant k : ${S}(7 downto 0) := (7 downto 4 => '1', 0 to 4 => '0');`, index(4)],
    [`constant k : ${S}(7 downto 0) := (0 to 6 => '1', 2 => '0', 5 => '1', 7 => '0');`, index(2)],
    ['type m is array (0 to 3) of integer; constant k : m := (0 => 1, 1 => 2, 0 => 3, others => 0);', index(0)],
    ['type m is array (natural range <>) of integer; constant k : m := (0 => 1, 1 => 2, 1 => 3);', index(1)],
    [`subtype n is ${S}(3 downto 0); constant k : n := n'(3 => '1', 3 => '0', others => '1');`, index(3)],
    ["constant k : string(1 to 3) := (1 => 'a', 2 => 'b', 1 => 'c', others => '.');", index(1)],
    ['type r is record a, b : integer; end record; constant k : r := (a => 1, b => 2, a => 3);', ["error 4: aggregate has two elements for field 'a'"]],
    // (each once)
    [`constant k : ${S}(7 downto 0) := (7 downto 4 => '1', 0 to 2 => '0', 3 => '1');`, []],
    [`constant k : ${S}(3 downto 0) := (0 => '1', 2 => '0', 1 | 3 => '1');`, []],
    ['type r is record a, b : integer; end record; constant k : r := (a => 1, others => 3);', []],
  ]) assert.deepEqual([decl, messages(decl)], [decl, expected]);
});
test('#11696 the messages in Portuguese', () => {
  assert.equal(hdlText('aggregate has two elements for index 3'), 'o agregado tem dois elementos para o índice 3');
  assert.equal(hdlText("aggregate has two elements for field 'a'"), "o agregado tem dois elementos para o campo 'a'");
});

const design = (stmt) => `${L}entity t is end; architecture a of t is signal s : ${S}(3 downto 0) := "0001";
function f(x : ${S}) return string is variable r : string(1 to x'length); variable k : integer := 1; begin
  for i in x'range loop if x(i) = '1' then r(k) := '1'; else r(k) := '0'; end if; k := k + 1; end loop;
  return integer'image(x'left) & " " & integer'image(x'right) & " " & r; end;
begin process variable v : ${S}(3 downto 0); variable u : unsigned(3 downto 0) := "0010"; begin wait for 1 ns; ${stmt} wait; end process; end;`;
function said(stmt) {
  const d = designOf([{ path: 't.vhd', lang: 'vhdl', text: design(stmt) }], 't'), sim = new Simulator(d, {});
  sim.run(5000);
  return [[...d.lib.errors, ...d.diags].map((m) => m.message), sim.log.map((l) => l.text.match(/R (.*)$/)?.[1] ?? l.text)];
}
test('#11696 an aggregate with named choices beside &, and the bounds of an empty range', () => {
  for (const [stmt, expected] of [
    ["v := (3 => '1', 2 => '0') & \"11\"; report \"R \" & f(v);", '3 0 0111'],
    ["v := \"11\" & (3 => s(0), 2 => '0'); report \"R \" & f(v);", '3 0 1101'],
    ["v := (1 downto 0 => '1') & (5 to 6 => '0'); report \"R \" & f(v);", '3 0 1100'],
    ["v := '1' & (0 => '0') & \"01\"; report \"R \" & f(v);", '3 0 1001'],
    ["report \"R \" & f((3 => '1', 2 => '0') & \"11\");", '0 3 0111'],
    [`u := (3 => '1', 2 => '0') & u(1 downto 0); report "R " & f(${S}(u));`, '3 0 0110'],
    ["report \"R \" & f((3 downto 4 => '1'));", '4 3 '],
    ["report \"R \" & f((4 to 3 => '1'));", '4 3 '],
    [`report "R " & f(${S}'(7 downto 9 => '1'));`, '9 7 '],
  ]) assert.deepEqual([stmt, ...said(stmt)], [stmt, [], [expected]]);
  for (const [stmt, message] of [
    ["v := (others => '1') & \"11\";", 'aggregate with others needs a constrained target'],
    ["v := (3 => '1', 1 => '0') & \"11\";", 'aggregate has no element for index 2'],
    ["v := (3 => '1', 3 => '0') & \"11\";", 'aggregate has two elements for index 3'],
  ]) assert.throws(() => said(stmt), { message }, stmt);
});
test('#11696 the synthesis has the same bits', { timeout: 60000 }, () => same([{ path: 't.vhd', lang: 'vhdl', text: `${L}entity t is port (s : in ${S}(3 downto 0); y : out ${S}(7 downto 0)); end;
architecture a of t is begin y <= (3 => s(0), 2 => '1') & s & (0 to 1 => s(3)); end;` }], 't', { minBits: 3000 }));
