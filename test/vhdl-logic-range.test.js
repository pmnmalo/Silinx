// bit, std_logic, std_ulogic and character as a range (#12070): a loop, a generate and an array's index have every value of the type, in its order.
// Each form's reports are GHDL 6.1.0's (a 'U' is 'X' to Silinx's four values), and each circuit is compared with its RTL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffSynth } from './diff-synth.js';
import { designOf } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import { checkVhdlTypes } from '../core/vhdl-types.js';

const LIB = 'library ieee; use ieee.std_logic_1164.all;\n';
// name, the architecture's declarations, the process's, its statements, what they report, the architecture's statements
const FORMS = [
  [`loop bit`, ``, `variable n : integer := 0; `, `for i in bit loop n := n + 1; end loop; report integer'image(n);`, `2`],
  [`loop std_logic`, ``, `variable n : integer := 0; `, `for i in std_logic loop n := n + 1; end loop; report integer'image(n);`, `9`],
  [`loop std_ulogic`, ``, `variable n : integer := 0; `, `for i in std_ulogic loop n := n + 1; end loop; report integer'image(n);`, `9`],
  [`loop bit range '0' to '1'`, ``, `variable n : integer := 0; `, `for i in bit range '0' to '1' loop n := n + 1; end loop; report integer'image(n);`, `2`],
  [`loop bit range '1' downto '0'`, ``, `variable n : integer := 0; `, `for i in bit range '1' downto '0' loop n := n + 1; end loop; report integer'image(n);`, `2`],
  [`loop character range 'a' to 'e'`, ``, `variable n : integer := 0; `, `for i in character range 'a' to 'e' loop n := n + 1; end loop; report integer'image(n);`, `5`],
  [`loop character`, ``, `variable n : integer := 0; `, `for i in character loop n := n + 1; end loop; report integer'image(n);`, `256`],
  [`loop std_logic range '0' to '1'`, ``, `variable n : integer := 0; `, `for i in std_logic range '0' to '1' loop n := n + 1; end loop; report integer'image(n);`, `2`],
  [`loop std_logic range 'U' to 'X'`, ``, `variable n : integer := 0; `, `for i in std_logic range 'U' to 'X' loop n := n + 1; end loop; report integer'image(n);`, `2`],
  [`loop bit'left to bit'right`, ``, `variable n : integer := 0; `, `for i in bit'left to bit'right loop n := n + 1; end loop; report integer'image(n);`, `2`],
  [`loop std_logic'low to std_logic'high`, ``, `variable n : integer := 0; `, `for i in std_logic'low to std_logic'high loop n := n + 1; end loop; report integer'image(n);`, `9`],
  [`two loops, xor`, ``, `variable x : bit_vector(0 to 3); variable k : integer := 0;`, `for i in bit loop for j in bit loop x(k) := i xor j; k := k + 1; end loop; end loop; for q in 0 to 3 loop report bit'image(x(q)); end loop;`, `'0' '1' '1' '0'`],
  [`loop var image`, ``, ``, `for i in bit loop report bit'image(i); end loop;`, `'0' '1'`],
  [`loop var std image`, ``, ``, `for i in std_logic loop report std_logic'image(i); end loop;`, `'X' 'X' '0' '1' 'Z' 'W' 'L' 'H' '-'`],
  [`loop var case`, ``, `variable n : integer := 0; `, `for i in bit loop case i is when '0' => n := n + 1; when '1' => n := n + 10; end case; end loop; report integer'image(n);`, `11`],
  [`reverse`, ``, ``, `for i in bit'high downto bit'low loop report bit'image(i); end loop;`, `'1' '0'`],
  [`table bit`, `type m is array (bit) of integer; constant k : m := (5, 7);`, `variable a : bit := '1';`, `report integer'image(k('0')); report integer'image(k(a)); report integer'image(k'length);`, `5 7 2`],
  [`table bit named`, `type m is array (bit) of integer; constant k : m := ('1' => 5, '0' => 7);`, `variable a : bit := '1';`, `report integer'image(k('0')); report integer'image(k(a));`, `7 5`],
  [`table std`, `type m is array (std_logic) of integer; constant k : m := (10, 11, 12, 13, 14, 15, 16, 17, 18);`, `variable a : std_logic := 'Z';`, `report integer'image(k('1')); report integer'image(k(a)); report integer'image(k'length);`, `13 14 9`],
  [`table std named`, `type m is array (std_ulogic) of integer; constant k : m := ('0' => 5, '1' => 6, others => 9);`, `variable a : std_logic := '1';`, `report integer'image(k('0')); report integer'image(k(a)); report integer'image(k('Z'));`, `5 6 9`],
  [`table of tables`, `type m is array (bit, bit) of integer; constant k : m := ((1, 2), (3, 4));`, `variable a : bit := '1';`, `report integer'image(k(a, '0'));`, `3`],
  [`loop over table range`, `type m is array (bit) of integer; constant k : m := (5, 7);`, `variable n : integer := 0; `, `for i in k'range loop n := n * 10 + k(i); end loop; report integer'image(n);`, `57`],
  [`table char`, `type m is array (character range 'a' to 'c') of integer; constant k : m := (5, 6, 7);`, ``, `report integer'image(k('b'));`, `6`],
  [`char loop`, ``, `variable n : integer := 0; `, `for i in character range 'a' to 'e' loop if i = 'c' then n := n + 100; end if; n := n + character'pos(i); end loop; report integer'image(n);`, `595`],
  [`char image`, ``, ``, `for i in character range 'a' to 'c' loop report character'image(i); end loop;`, `'a' 'b' 'c'`],
  [`char string`, ``, `variable s : string(1 to 3); variable k : integer := 1;`, `for i in character range 'x' to 'z' loop s(k) := i; k := k + 1; end loop; report s;`, `xyz`],
  [`char table named`, `type m is array (character range 'a' to 'c') of integer; constant k : m := ('b' => 1, others => 2);`, `variable c : character := 'b';`, `report integer'image(k(c)); report integer'image(k('a'));`, `1 2`],
  [`char full table`, `type m is array (character) of integer; constant k : m := ('b' => 1, others => 2);`, `variable c : character := 'b';`, `report integer'image(k(c)); report integer'image(k('a')); report integer'image(k'length);`, `1 2 256`],
  [`pass to function`, `function f(x : bit) return integer is begin if x = '1' then return 5; end if; return 3; end; function f(x : integer) return integer is begin return 9; end;`, ``, `for i in bit loop report integer'image(f(i)); end loop;`, `3 5`],
  [`conv`, ``, `variable v : std_logic;`, `for i in bit loop v := to_stdulogic(i); report std_logic'image(v); end loop;`, `'0' '1'`],
  [`std assign`, ``, `variable v : std_logic;`, `for i in std_logic loop v := i; report std_logic'image(v); end loop;`, `'X' 'X' '0' '1' 'Z' 'W' 'L' 'H' '-'`],
  [`exit, if`, ``, `variable n : integer := 0; `, `for i in std_logic loop exit when i = 'Z'; if i = '1' then n := n + 10; end if; n := n + 1; end loop; report integer'image(n);`, `14`],
  [`std sub to_01`, ``, `variable n : integer := 0; `, `for i in std_logic range 'X' to '1' loop n := n + 1; report std_logic'image(i); end loop;`, `'X' '0' '1'`],
  [`two dim std`, `type m is array (std_logic, std_logic) of integer; signal q : integer;`, `variable k : m := (others => (others => 1)); variable a : std_logic := 'H';`, `k('1', 'H') := 8; report integer'image(k('1', a)); report integer'image(k(a, '1'));`, `8 1`],
  [`unconstrained by bit`, `type m is array (bit range <>) of integer; constant k : m(bit) := (4, 6); constant l : m('0' to '1') := (7, 8);`, ``, `report integer'image(k('1')); report integer'image(l('1'));`, `6 8`],
  [`table of positions`, `type m is array (std_logic'low to std_logic'high) of integer; constant k : m := (0, 1, 2, 3, 4, 5, 6, 7, 8);`, ``, `report integer'image(k('L'));`, `6`],
  [`aggregate range`, `type m is array (std_logic) of integer; constant k : m := ('U' to 'X' => 1, '0' | 'L' => 2, '1' | 'H' => 3, others => 4);`, `variable n : integer := 0; `, `for i in std_logic loop n := n * 10 + k(i); end loop; report integer'image(n);`, `112344234`],
  [`bit bounds`, `type m is array (bit) of integer; constant k : m := (4, 6);`, ``, `for i in k'low to k'high loop report bit'image(i); end loop;`, `'0' '1'`],
  [`reverse range`, `type m is array (bit) of integer; constant k : m := (4, 6);`, ``, `for i in k'reverse_range loop report integer'image(k(i)); end loop;`, `6 4`],
  [`subtype`, `subtype b is std_logic range '0' to '1';`, `variable n : integer := 0; `, `for i in b loop n := n + 1; end loop; report integer'image(n);`, `2`],
  [`subtype whole`, `subtype b is bit; subtype e is character range 'a' to 'c';`, `variable n : integer := 0; `, `for i in b loop n := n + 1; end loop; for i in e loop n := n + 10; end loop; report integer'image(n);`, `32`],
  [`pos in a loop`, ``, ``, `for i in std_logic loop report integer'image(std_logic'pos(i)); end loop;`, `0 1 2 3 4 5 6 7 8`],
  [`generate over enumeration`, `type l is (p, q, r); signal s : bit_vector(0 to 2);`, ``, `wait for 1 ns; for k in 0 to 2 loop report bit'image(s(k)); end loop;`, `'1' '1' '1'`, `g : for i in l generate s(l'pos(i)) <= '1'; end generate;`],
  [`nested subtype of a range`, `subtype b is std_logic range '0' to '1'; type m is array (b) of integer; constant k : m := (4, 6);`, ``, `for i in b loop report integer'image(k(i)); end loop; report integer'image(k('1'));`, `4 6 6`],
  [`descending subtype`, `subtype b is bit range '1' downto '0';`, ``, `for i in b loop report bit'image(i); end loop;`, `'1' '0'`],
  [`table write`, `type m is array (bit) of integer;`, `variable k : m := (others => 0); `, `for i in bit loop k(i) := bit'pos(i) + 3; end loop; report integer'image(k('0')); report integer'image(k('1'));`, `3 4`],
  [`beside two enumerations that share literals (#11944, #12067)`, `type s1 is (idle, run, stop); type s2 is (stop, idle, load); type m is array (std_logic) of integer; type n1 is array (s1) of integer; type n2 is array (s2) of integer;
constant k : m := ('0' => 5, '1' => 6, 'Z' => 7, others => 9); constant k1 : n1 := (idle => 1, run => 2, stop => 3); constant k2 : n2 := (idle => 4, others => 8);
function f(x : s1; b : bit) return integer is begin if b = '1' then return k1(x); end if; return 0; end;
function f(x : s2; b : bit) return integer is begin if b = '1' then return 10 * k2(x); end if; return 0; end;`, `variable a : s1 := idle; variable b : s2 := idle; variable n : integer := 0;`,
    `for i in bit loop n := n * 100 + f(a, i) + f(b, i); if a = idle and i = '1' and b = idle then n := n + 100; end if; end loop; report integer'image(n); for i in s2 range idle to load loop report integer'image(k2(i)); end loop; for i in std_logic loop if i = 'Z' and a = idle then report integer'image(k(i) + k('1') + k1(idle) + k2(idle)); end if; end loop;`, `141 4 8 18`],
  [`a table by std_logic with a call of a shared literal: its index, its argument (#12047)`, `type s1 is (idle, run, stop); type s2 is (stop, idle, load); type m is array (std_logic) of integer; constant k : m := ('0' => 5, '1' => 6, 'Z' => 7, others => 9);
function g(x : s1) return std_logic is begin if x = idle then return 'Z'; end if; return '1'; end; function g(x : s2) return integer is begin return 100 + s2'pos(x); end;
function h(x : s1; n : integer) return integer is begin return n + s1'pos(x); end; function h(x : s2; n : integer) return std_logic is begin if n = 7 and x = idle then return '0'; end if; return '1'; end;`, `variable n : integer; variable v : m := (others => 0);`,
    `report integer'image(k(g(idle))); n := h(idle, k('Z')); report integer'image(n); report integer'image(k(h(idle, k('Z')))); report integer'image(k(h(idle, k(g(idle))))); v(g(stop)) := 3; report integer'image(v('1')) & integer'image(v('Z'));`, `7 7 5 5 30`],
  [`a loop over bit with a call of a shared literal: in its body, as its bound (#12047)`, `type s1 is (idle, run, stop); type s2 is (stop, idle, load);
function g(x : s1; b : bit) return integer is begin if b = '1' then return 10 + s1'pos(x); end if; return 1; end; function g(x : s2; b : bit) return bit is begin if x = idle then return not b; end if; return b; end;
function e(x : s1) return bit is begin if x = idle then return '1'; end if; return '0'; end; function e(x : s2) return integer is begin return 7; end;`, `variable n : integer := 0; variable c : bit; variable t : integer := 0;`,
    `for i in bit loop n := n * 100 + g(idle, i); c := g(idle, i); if c = i then t := t + 1; end if; end loop; report integer'image(n); report integer'image(t); for i in bit range '0' to e(idle) loop t := t + 1 + bit'pos(i); end loop; report integer'image(t); for i in bit range e(idle) to '1' loop t := t + 10; end loop; report integer'image(t);`, `110 0 3 13`],
];
for (const [name, decl, vars, stmts, want, conc = ''] of FORMS) {
  test(`#12070 the simulation: ${name}`, () => {
    const text = `${LIB}entity tb is end;\narchitecture x of tb is ${decl} begin ${conc} process ${vars} begin ${stmts} wait; end process; end;`;
    const sim = new Simulator(designOf([{ path: 't.vhd', lang: 'vhdl', text }], 'tb'), { files: new Map([['t.vhd', text]]) });
    sim.run(5000);
    assert.equal(sim.log.map(l => l.text).join(' ').replace(/'/g, ''), want.replace(/'/g, ''));
    assert.deepEqual(checkVhdlTypes([{ path: 't.vhd', text }]).findings.map(f => f.message), []);
  });
}

const V4 = 'std_logic_vector(3 downto 0)';
const circuit = (ports, decl, stmts) => diffSynth({ name: 't', top: 't', sim: { cycles: 32 },
  sources: [{ path: 't.vhd', lang: 'vhdl', text: `${LIB}entity t is port (${ports}); end;\narchitecture r of t is\n${decl}\nbegin\n${stmts}\nend;` }] });
const CIRCUITS = {
  'a table by bit': [`a : in bit; y : out ${V4}`, `type m is array (bit) of ${V4}; constant k : m := ("0101", "1010");`, 'y <= k(a);'],
  'a table by std_logic': [`a, b : in std_logic; y : out ${V4}`, `type m is array (std_logic) of ${V4}; constant k : m := ('0' => "0101", '1' => "1010", others => "0000");`, 'y <= k(a and b);'],
  'a table of two dimensions': [`a, b : in std_logic; y : out ${V4}`, `type m is array (std_logic, std_logic) of ${V4};
constant k : m := ('0' => ('0' => "0101", '1' => "0011", others => "0000"), '1' => ('0' => "1001", '1' => "1110", others => "0000"), others => (others => "0000"));`, 'y <= k(a, b);'],
  'registers by bit': ['clk, d, w : in std_logic; s : in bit; y : out std_logic', 'type m is array (bit) of std_logic; signal r : m;',
    "process (clk) begin if rising_edge(clk) then if w = '1' then r(s) <= d; end if; end if; end process; y <= r(not s);"],
  'a loop over bit': ['a : in bit_vector(3 downto 0); s : in bit; y : out bit', '',
    "process (a, s) variable v : bit; begin v := '0'; for i in bit loop if s = i then v := v xor a(bit'pos(i)); end if; v := v xor (a(2) and i); end loop; y <= v; end process;"],
  "a loop over std_logic's '0' and '1'": ['a : in std_logic_vector(1 downto 0); s : in std_logic; y : out std_logic', '',
    "process (a, s) variable v : std_logic; begin v := '0'; for i in std_logic range '0' to '1' loop if s = i then v := v xor (a(1) and i) xor a(0); end if; end loop; y <= v; end process;"],
  'a loop over bit and a table by std_logic, beside two state machines that share idle': ['clk, a, b : in std_logic; y : out std_logic_vector(1 downto 0)',
    `type s1 is (idle, run, stop); type s2 is (stop, idle, load); signal p : s1 := idle; signal q : s2 := idle;
type m is array (std_logic) of std_logic_vector(1 downto 0); constant k : m := ('0' => "01", '1' => "10", others => "00");`,
    `process (clk) begin if rising_edge(clk) then
  case p is when idle => if a = '1' then p <= run; end if; when run => p <= stop; when stop => p <= idle; end case;
  case q is when idle => if b = '1' then q <= load; end if; when load => q <= stop; when stop => q <= idle; end case; end if; end process;
process (a, b, p, q) variable v : std_logic_vector(1 downto 0); begin v := k(a); for i in bit loop if to_bit(b) = i and p = idle and q /= idle then v := v xor k(to_stdulogic(i)); end if; end loop; y <= v; end process;`],
  'a generate over bit': ['a, b : in bit; y : out bit_vector(1 downto 0)', '', "g : for i in bit generate y(bit'pos(i)) <= (a and i) xor b; end generate;"],
};
for (const [name, form] of Object.entries(CIRCUITS)) {
  test(`#12070 the circuit: ${name}`, async () => {
    const r = await circuit(...form);
    assert.equal(r.status, 'pass', r.reason);
    assert.deepEqual(r.warnings, []);
  });
}

test('#12070 the synthesis refuses a loop whose parameter is a value that no circuit has', async () => {
  const r = await circuit('a : in std_logic; y : out std_logic', '', "process (a) variable v : std_logic; begin v := '0'; for i in std_logic loop if a = i then v := not v; end if; end loop; y <= v; end process;");
  assert.equal(r.status, 'unsupported');
  assert.match(r.reason, /^a loop's parameter over the nine values of std_logic cannot be synthesized/);
});
