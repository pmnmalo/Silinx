// A VHDL string with bounds of its own, string(4 downto 1), string(3 to 5), and an alias that gives some (#12140): every string was numbered
// from 1 upwards, with no message. The values are GHDL 6.1.0's (--std=93).
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';

const run = (s, v = '', d = '') => {
  const sources = [{ path: 't.vhd', lang: 'vhdl', text: `entity tb is end;\narchitecture a of tb is\n${d}\nbegin\nprocess\n${v}\nbegin\n${s}\nwait; end process;\nend;` }];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources, lint: false }).diags.map(x => x.message), []);
  const r = simulate(sources, 'tb', { until: 1e7 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(x => x.message), []);
  return r.sim.log;
};
const said = (...a) => { const log = run(...a); assert.deepEqual(log.filter(l => l.kind !== 'note').map(l => l.text), []); return log.map(l => l.text.trim()); };
const fails = (...a) => run(...a).map(l => l.text.trim())[0].replace(/ \(in .*/, '');
const S = 'variable s : string(4 downto 1) := "abcd"; variable t : string(3 to 5) := "abc"; variable u : string(1 to 4) := "efgh";';
const int = x => `integer'image(${x})`;

test('#12140 characters, slices and attributes of a string declared with other bounds; a constant, a subtype, a signal, a record', () => {
  assert.deepEqual(said(`report s(4) & s(1) & t(3) & t(5) & k(4) & h(8) & q.n(2); report s(3 downto 2) & t(4 to 5);
    report ${int("s'left")} & ${int("s'right")} & ${int("s'high")} & ${int("s'low")} & ${int("s'length")} & ${int("t'left")} & ${int("t'right")} & boolean'image(s'ascending) & boolean'image(t'ascending);
    report boolean'image(s = "abcd") & boolean'image(s < "b") & s & t;`, S,
  'constant k : string(3 to 5) := "xyz"; subtype st is string(8 downto 5); signal h : st := "1234"; type r is record n : string(2 downto 1); end record; signal q : r := (n => "pq");'),
  ['adacy1p', 'bcbc', '4141435falsetrue', 'truetrueabcdabc']);
});

test("#12140 its 'range and 'reverse_range", () => {
  assert.deepEqual(said(`for i in s'range loop report ${int('i')} & s(i); end loop; for i in t'reverse_range loop report ${int('i')} & t(i); end loop;`, S), ['4a', '3b', '2c', '1d', '5c', '4b', '3a']);
});

test('#12140 as a target: a character and a slice, of a variable, a signal and a record', () => {
  assert.deepEqual(said(`s(3) := 'Z'; s(2 downto 1) := "YX"; report s; t(5) := '5'; t(3 to 4) := "34"; report t;
    g(4) <= '!'; g(2 downto 1) <= "??"; q.n(1) <= 'Q'; wait for 1 ns; report g & q.n;`, S,
  'signal g : string(4 downto 1) := "abcd"; type r is record n : string(2 downto 1); end record; signal q : r := (n => "pq");'), ['aZYX', '345', '!b??pQ']);
});

test('#12140 an alias in the other direction, of a slice, and with other bounds', () => {
  assert.deepEqual(said(`report a2(4) & a2(1) & a3(3) & a3(5) & a4(11) & a4(15); report a2(3 downto 2) & a4(12 to 13); a2(4) := 'J'; a2(2 downto 1) := "xy"; report v;
    a4(14 to 15) := "zw"; report v; a2 := "abcd"; report v & a2; report ${int("a2'left")} & ${int("a4'high")};`,
  'variable v : string(1 to 5) := "Hello"; alias a2 : string(4 downto 1) is v(1 to 4); alias a3 : string(3 to 5) is v(3 to 5); alias a4 : string(11 to 15) is v;'),
  ['HlloHo', 'elel', 'Jexyo', 'Jexzw', 'abcdwabcd', '415']);
});

test('#12140 given to a parameter: with no bounds, its own are kept; with some, the parameter\'s', () => {
  assert.deepEqual(said(`report first(s) & first(t) & first(u) & first("xy") & c4(u) & c4("qrst"); report ${int('l(s)')} & " " & ${int('l(t)')} & " " & ${int('l(u)')}; put(s(3 downto 2)); put(u(1 to 2)); report s & u;`, S,
    `function first(x : string) return character is begin return x(x'left); end; function l(x : string) return integer is begin return x'left * 100 + x'right; end;
    function c4(x : string(4 downto 1)) return character is begin return x(4); end; procedure put(x : out string(2 downto 1)) is begin x(2) := 'M'; x(1) := 'N'; end;`),
  ['aaexeq', '401 305 104', 'aMNdMNgh']);
});

test('#12140 an index or a slice out of its bounds is said with its own numbers', () => {
  const v = `${S} variable i : integer := 1;`;
  assert.equal(fails('report "x" & t(i);', v), 'index 1 out of range for a string of length 3');
  assert.equal(fails("t(i) := 'x';", v), 'index 1 out of range for a string of length 3');
  assert.equal(fails('t(i to 3) := "xyz";', v), 'slice 1 to 3 out of range for a string of length 3');
  const r = simulate([{ path: 't.vhd', lang: 'vhdl', text: 'entity tb is end;\narchitecture a of tb is\nsignal v : string(1 to 5) := "Hello"; alias b : string(4 downto 1) is v; begin end;' }], 'tb', { until: 1 });
  assert.deepEqual(r.errors.map(e => `${e.line}: ${e.message}`), ["3: alias 'b' has 4 elements, and the object it names has 5"]);
});

test('#12140 a slice of constant bounds keeps them in a parameter, a constant and an alias with none', () => {
  const D = `constant k : string := "ABCDEF"; constant m : string := k(3 to 5); constant o : string(6 downto 1) := "ABCDEF"; constant p : string := o(4 downto 2);
    function b(x : string) return string is begin return integer'image(x'left) & " " & integer'image(x'right) & " " & integer'image(x'length) & x(x'left) & x(x'right) & boolean'image(x'ascending); end;
    function all_of(x : string) return string is variable r : string(1 to 12); variable n : integer := 1; begin
      for i in x'range loop r(n to n + 1) := integer'image(i) & x(i); n := n + 2; end loop; for i in x'reverse_range loop r(n) := x(i); n := n + 1; end loop; return r(1 to n - 1); end;
    function up(x : string) return string is begin return x(4) & x(4 to 5); end; function dn(x : string) return string is begin return x(6) & x(6 downto 5); end;
    function inner(x : string) return string is constant y : string := x; begin return b(y) & b(x(x'left + 1 to x'right)); end;`;
  const v = 'variable s : string(1 to 6) := "ABCDEF"; variable d : string(9 downto 4) := "ABCDEF"; alias al : string is s(3 to 5);';
  assert.deepEqual(said('report b(s(3 to 5)); report b(d(7 downto 5)); report b(s(1 to 2)); report b(s(3 to 5)(4 to 5)); report b(s(2 to 3) & d(5 downto 4));', v, D),
    ['3 5 3CEtrue', '7 5 3CEfalse', '1 2 2ABtrue', '4 5 2DEtrue', '1 4 4BFtrue']);
  assert.deepEqual(said('report all_of(s(3 to 5)); report all_of(d(7 downto 5)); report up(s(3 to 5)); report dn(d(7 downto 5)); report inner(s(3 to 5));', v, D),
    ['3C4D5EEDC', '7C6D5EEDC', 'DDE', 'DDE', '3 5 3CEtrue4 5 2DEtrue']);
  assert.deepEqual(said(`report ${int("m'left")} & m(4) & m; report ${int("p'left")} & p(3) & ${int("p'right")}; report ${int("al'left")} & al(4); report boolean'image(s(3 to 5) = m and s(3 to 5) = "CDE" and s(3 to 5) /= s(1 to 3));`, v, D),
    ['3DCDE', '4D2', '3D', 'true']);
});

test('#12140 a subprogram that calls itself on a part of its string ends: by its length, by "", two that call each other, a procedure', () => {
  const D = `constant k : string(1 to 6) := "ABCDEF";
    function n(x : string) return integer is begin if x'length = 0 then return 0; else return 1 + n(x(x'left + 1 to x'right)); end if; end;
    function m(x : string) return integer is begin if x = "" then return 0; else return 1 + m(x(x'left + 1 to x'right)); end if; end;
    procedure p(x : string) is begin if x'length > 0 then report "p" & x(x'left); p(x(x'left + 1 to x'right)); end if; end;
    function od(x : string) return boolean;
    function ev(x : string) return boolean is begin if x = "" then return true; end if; return od(x(x'left + 1 to x'right)); end;
    function od(x : string) return boolean is begin if x = "" then return false; end if; return ev(x(x'left + 1 to x'right)); end;
    function w(x : string; i : integer) return string is begin if i = 0 then return x(4) & ""; end if; return w(x, i - 1) & x(x'left); end;`;
  assert.deepEqual(said(`report ${int('n(k(2 to 3))')} & ${int('n(k(3 to 6))')} & ${int('n(k)')}; report ${int('m(k(2 to 3))')} & ${int('m(k(3 to 6))')} & ${int('m(k)')};
    p(k(3 to 5)); report boolean'image(ev(k(2 to 3))) & boolean'image(ev(k(2 to 4))) & boolean'image(od(k(4 to 6))); report w(k(3 to 5), 2);`, '', D),
  ['246', '246', 'pC', 'pD', 'pE', 'truefalsetrue', 'DCC']);
});

test("#12140 a generic and a qualified expression of bounds of their own keep them, whatever the value's", () => {
  const L = "function l(x : string) return string is begin return integer'image(x'left) & integer'image(x'right) & x(x'left); end;";
  const text = `entity g is generic (n : string(1 to 3) := "..."; w : string(1 to 4) := "1234"; o : string := "q"; r : string(6 downto 4) := "zzz"); end;
architecture a of g is ${L} begin process begin report n(1) & n(3) & w(1) & integer'image(n'left) & l(n) & l(w) & l(o) & r(6) & l(r); wait; end process; end;
entity t is end;
architecture a of t is constant k : string(1 to 6) := "ABCDEF"; constant d : string(4 downto 1) := "wxyz"; begin
  u : entity work.g generic map (n => k(3 to 5), w => d, o => k(4 to 5), r => k(1 to 3)); end;`, sources = [{ path: 't.vhd', lang: 'vhdl', text }];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources, lint: false }).diags.map(x => x.message), []);
  assert.deepEqual(simulate(sources, 't', { until: 1e7 }).sim.log.map(l => l.text.trim()), ['CEw113C14w45DA64A']);
  assert.deepEqual(said(`report l(w'(k(3 to 5)));`, '', `constant k : string(1 to 6) := "ABCDEF"; subtype w is string(1 to 3); ${L}`), ['13C']);
});

test('#12140 a slice against the direction of the string, a target, stops the simulation', () => {
  const v = `${S} variable i : integer := 1;`;
  assert.equal(fails('s(i to 3) := "xyz";', v), "slice 1 to 3 of 's' against its direction (4 downto 1)");
  assert.equal(fails('t(5 downto 3) := "xyz";', v), "slice 5 downto 3 of 't' against its direction (3 to 5)");
  assert.deepEqual(said('s(3 to i) := ""; s(2 to 2) := "Z"; report s;', v), ['abZd']);
});
