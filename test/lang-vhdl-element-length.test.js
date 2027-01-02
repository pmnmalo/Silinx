// An element of an aggregate, of an array of vectors or of a record, of another length than the one declared has the warning that the same value assigned
// alone has (#12016): GHDL 6.1.0 stops each of these with a bound check failure, in --std=93 and --std=08, and takes the right ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hdlCheck } from '../core/hdl-check.js';

const TYPES = `subtype w4 is std_logic_vector(3 downto 0); type m is array (0 to 1) of w4; type u is array (natural range <>) of w4; type r is record d : w4; e : std_logic; end record;
type rr is record a : r; b : m; end record; type mm is array (0 to 1) of m; type sm is array (0 to 1) of signed(3 downto 0); type im is record i : integer; u : unsigned(3 downto 0); end record;
signal x : m; signal xu : u(0 to 1); signal y : r; signal z : rr; signal q : mm; signal s : sm; signal t : im; signal n : integer;
signal v, h : w4; signal l6 : std_logic_vector(5 downto 0); signal b : std_logic; signal su : unsigned(3 downto 0);
function f(a : m) return integer is begin return 1; end; function fr(a : r) return integer is begin return 2; end; function g(a : u) return integer is begin return a'length; end;
function w(k : integer) return std_logic_vector is variable o : std_logic_vector(k - 1 downto 0) := (others => '1'); begin return o; end;`;
const said = (stmt, std) => {
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\nentity tb is end;\narchitecture a of tb is\n${TYPES}\nbegin\nprocess begin\n${stmt}\nwait; end process;\nend;`;
  return hdlCheck({ path: 't.vhd', sources: [{ path: 't.vhd', lang: 'vhdl', text, std, vhdl2008: std === '2008' }], lint: false }).diags.map(d => `${d.severity} ${d.line - 12}: ${d.message}`);
};
const other = n => `warning 0: width mismatch: target is 4 bits, value is ${n} bits`;

const WRONG = [['x <= (v, h(1 downto 0));', 2], ['x <= (v, l6);', 6], ['x <= (0 => v, 1 => l6);', 6], ['x <= (0 => v, others => l6);', 6], ['x <= (0 to 1 => l6);', 6], ['x <= (v, "01" & b);', 3], ['x <= (v, not l6);', 6],
  ['xu <= (v, l6);', 6], ['y <= (v(1 downto 0), b);', 2], ['y <= (d => l6, e => b);', 6], ['z <= ((v(1 downto 0), b), (v, h));', 2], ['z <= ((v, b), (v, h(2 downto 0)));', 3], ['q <= ((v, h), (v, l6));', 6], ['q <= (others => (others => l6));', 6],
  ['s <= (signed(v), signed(l6));', 6], ['t <= (1, su * su);', 8], ['n <= f((v, l6));', 6], ['n <= fr((l6, b));', 6], ['n <= g((v, l6));', 6], ["x <= m'(v, l6);", 6], ['x(0 to 1) <= (v, l6);', 6]];

test('#12016 an element of another length than the array\'s or the field\'s has the warning of an assignment, once', () => {
  for (const std of ['93', '2008']) for (const [stmt, n] of WRONG) assert.deepEqual(said(stmt, std), [other(n)], `${stmt} ${std}`);
  // the same as the value assigned alone; one for each element
  assert.deepEqual(said('x(1) <= l6;'), [other(6)]);
  assert.deepEqual(said('x <= (l6, h(1 downto 0));'), [other(6), other(2)]);
});

test('#12016 elements of the length declared have no message', () => {
  for (const std of ['93', '2008']) for (const stmt of ['x <= (v, h);', "x <= (v, (others => '0'));", "x <= (v, ('1', '0', b, b));", 'x <= (v, w(4));', 'x <= (v, "01" & b & b);', 'x <= (v, x"A");', 'y <= (l6(5 downto 2), b);', 'y <= (e => b, d => v);',
    'z <= ((v, b), (v, h));', 'q <= (others => (others => v));', 's <= (to_signed(1, 4), resize(signed(l6), 4));', 't <= (1, su + 1);', 'n <= f((v, h));', 'n <= fr((v, b));', 'n <= g((v, h, v));', "q <= (x, (v, h));"]) assert.deepEqual(said(stmt, std), [], `${stmt} ${std}`);
});
