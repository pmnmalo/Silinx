// A string that a VHDL function returns with no bounds of its own, `return string`, has its value's (#12196), where it was numbered from 1.
// IEEE 1076-1993 7.3.3, 3.2.1. The expected values are GHDL's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { hdlText } from '../web/js/i18n-hdl.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { runCells } from './diff-synth.js';

const sources = text => [{ path: 't.vhd', lang: 'vhdl', text }];
// (b: a string's left and right bounds, whether it goes upwards, and its text)
const HEAD = `entity tb is end;
architecture a of tb is
function b(x : string) return string is begin return integer'image(x'left) & ":" & integer'image(x'right) & ":" & boolean'image(x'ascending) & ":" & x; end;
function same(x : string) return string is begin return x; end;
`;
function run(text) {
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: sources(text), lint: false }).diags.map(d => `${d.line} ${d.severity}: ${d.message}`), []);
  const r = simulate(sources(text), 'tb', { until: 1e7 });
  assert.deepEqual([(r.errors ?? []).map(e => e.message), r.design.diags.map(d => `${d.line} ${d.severity}: ${d.message}`)], [[], []]);
  return r.sim.log.map(l => `${l.kind === 'note' ? '' : `${l.kind} `}${l.text.trim()}`);
}

const CASES = [
  ["a part of a string, upwards, downwards, known as it runs, null, through two calls", `begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3; 
begin
wait for 1 ns;
report b(same(s(3 to 5)));
report b(same(d(5 downto 3)));
report b(same(s));
report b(same("xy"));
report b(same(s(n to 5)));
report b(same(same(s(n to 5))));
report b(same(d(n downto 1)));
report b(same(s(2 to 3)) & "z");
report b(same(s(5 to 4)));
wait;
end process;
end;`,
    ["3:5:true:cde", "5:3:false:BCD", "1:6:true:abcdef", "1:2:true:xy", "3:5:true:cde", "3:5:true:cde", "3:1:false:DEF", "1:3:true:bcz", "5:4:true:"]],
  ["a variable of the function's own, and a part of it", `function f(k : integer) return string is variable v : string(4 to 6) := "xyz"; begin if k = 0 then return v; end if; return v(5 to 6); end; function g return string is variable v : string(6 downto 4) := "xyz"; begin return v; end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3; 
begin
wait for 1 ns;
report b(f(0));
report b(f(1));
report b(f(n));
report b(g);
wait;
end process;
end;`,
    ["4:6:true:xyz", "5:6:true:yz", "5:6:true:yz", "6:4:false:xyz"]],
  ["given to a constant, in an architecture and in a function", `constant c : string := same("abc"); function f return string is variable v : string(4 to 6) := "xyz"; begin return v; end; constant k : string := f; function h(x : string) return character is constant y : string := same(x); begin return y(y'left + 1); end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3; 
begin
wait for 1 ns;
report b(k);
report b(c);
report integer'image(k'left) & k(5) & integer'image(k'length);
report character'image(h(s(3 to 5)));
report b(k(5 to 6));
wait;
end process;
end;`,
    ["4:6:true:xyz", "1:3:true:abc", "4y3", "'d'", "5:6:true:yz"]],
  ["a function that calls itself, its result given to itself", `function skip(x : string) return string is begin if x'length > 2 then return skip(x(x'left + 1 to x'right)); end if; return x; end; function skd(x : string) return string is begin if x'length > 2 then return skd(x(x'left - 1 downto x'right)); end if; return x; end; function tw(x : string) return string is begin if x'length > 2 then return tw(tw(x(x'left - 1 downto x'right))); end if; return x; end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3; 
begin
wait for 1 ns;
report b(skip(s));
report b(skd(d));
report b(tw(d));
report b(skip(s(2 to 5)));
report b(skip(s(n to 6)));
wait;
end process;
end;`,
    ["5:6:true:ef", "2:1:false:EF", "2:1:false:EF", "4:5:true:de", "5:6:true:ef"]],
  ["\"\" in one branch, a part of the parameter in the other", `function t(x : string) return string is begin if x'length < 2 then return ""; end if; return x(x'left + 1 to x'right); end; function td(x : string) return string is begin if x'length < 2 then return ""; end if; return x(x'left - 1 downto x'right); end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3; 
begin
wait for 1 ns;
report b(t(s));
report b(t("a"));
report b(td(d(4 downto 2)));
report b(t(s(3 to 5)));
for i in 1 to 2 loop report t(s(i to i + 2)); end loop;
wait;
end process;
end;`,
    ["2:6:true:bcdef", "1:0:true:", "3:2:false:DE", "4:5:true:de", "bc", "cd"]],
  ["a subtype's bounds, a concatenation, a comparison and an assignment are as before", `subtype s3 is string(11 to 13); function f(x : string) return s3 is begin return x; end; function g(x : string) return string is begin return x & "!"; end; function h(x : string) return string is begin return integer'image(7) & x; end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3; 
begin
wait for 1 ns;
report b(f(s(2 to 4)));
report b(g(s(3 to 4)));
report b(h(s(3 to 4)));
assert same(s(3 to 5)) = "cde" report "no"; s(1 to 3) := same(s(3 to 5)); report s; s := same(d); report s;
for i in 3 to 4 loop report integer'image(i); end loop;
wait;
end process;
end;`,
    ["11:13:true:bcd", "1:3:true:cd!", "1:3:true:7cd", "cdedef", "ABCDEF", "3", "4"]],
  ["through a procedure, and a variable of x'range", `procedure p(x : in string; y : out string) is begin y := same(x); end; function low(x : string) return string is variable r : string(x'range) := x; begin return r; end; function nrm(x : string) return string is alias y : string(1 to x'length) is x; begin return y; end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3; 
begin
wait for 1 ns;
p(s(2 to 4), s(4 to 6)); report s;
report b(low(s(3 to 5)));
report b(low(d(5 downto 3)));
report b(low(s(n to 5)));
report b(nrm(s(n to 5)));
wait;
end process;
end;`,
    ["abcbcd", "3:5:true:cbc", "5:3:false:BCD", "3:5:true:cbc", "1:3:true:cbc"]],
];
for (const [what, text, want] of CASES) test(`#12196 ${what}`, () => assert.deepEqual(run(HEAD + text), want));

// (one that returns some strings upwards and some downwards: each value keeps its direction too)
const EITHER = [
  ["upwards, downwards and a literal of one character, through another function", `function m(k : integer) return string is variable u : string(3 to 5) := "ups"; variable w : string(8 downto 6) := "dwn"; begin if k = 0 then return u; elsif k = 1 then return w; end if; return "z"; end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3;
begin
wait for 1 ns;
report b(m(0));
report b(m(1));
report b(m(2));
report b(same(m(0)));
report b(same(m(1)));
report b(m(n - 2));
for k in 0 to 2 loop report b(m(k)); end loop;
wait;
end process;
end;`,
    ["3:5:true:ups", "8:6:false:dwn", "1:1:true:z", "3:5:true:ups", "8:6:false:dwn", "8:6:false:dwn", "3:5:true:ups", "8:6:false:dwn", "1:1:true:z"]],
  ["the attributes, the loops over the range, a constant and an alias of it", `function m(k : integer) return string is variable u : string(3 to 5) := "ups"; variable w : string(8 downto 6) := "dwn"; begin if k = 0 then return u; elsif k = 1 then return w; end if; return "z"; end;
procedure p(x : string) is begin report integer'image(x'low) & integer'image(x'high) & integer'image(x'length); report x(x'left) & x(x'right) & "";
for i in x'range loop report integer'image(i) & x(i); end loop;
l : for i in x'reverse_range loop next l when i = 4; exit l when i = 7; report integer'image(i) & x(i); end loop; end;
function c(x : string) return string is constant y : string := x; alias z : string is x; begin return y(y'left) & z(z'right) & ""; end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3;
begin
wait for 1 ns;
p(m(0));
p(m(1));
p(m(2));
report c(m(0)) & c(m(1));
wait;
end process;
end;`,
    ["353", "us", "3u", "4p", "5s", "5s", "3u", "683", "dn", "8d", "7w", "6n", "6n", "111", "zz", "1z", "1z", "usdn"]],
  ["a part of it, each way", `function m(k : integer) return string is variable u : string(3 to 5) := "ups"; variable w : string(8 downto 6) := "dwn"; begin if k = 0 then return u; elsif k = 1 then return w; end if; return "z"; end;
function f(x : string) return string is begin if x'ascending then return x(x'left + 1 to x'right); end if; return x(x'left - 1 downto x'right); end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3;
begin
wait for 1 ns;
report b(f(m(0)));
report b(f(m(1)));
report b(f(s(n to 5)));
report b(f(d(n downto 1)));
wait;
end process;
end;`,
    ["4:5:true:ps", "7:6:false:wn", "4:5:true:de", "2:1:false:EF"]],
  ["\"none\" beside the parameter, and a concatenation in one that calls itself: no warning", `function f(x : string) return string is begin if x'length = 0 then return "none"; end if; return x; end; function g(x : string) return string is begin if x'length <= 1 then return x; end if; return g(x(x'left - 1 downto x'right)) & x(x'left); end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3;
begin
wait for 1 ns;
report f(d);
report f(d(3 downto 1));
report b(f(d(n downto 1)));
report b(f(d(1 downto n)));
report b(f(d(1 downto 3)));
report b(f(""));
report b(g(d));
report b(g(d(3 downto 1)));
report b(g(d(1 downto 1)));
wait;
end process;
end;`,
    ["ABCDEF", "DEF", "3:1:false:DEF", "1:4:true:none", "1:4:true:none", "1:4:true:none", "1:6:true:FEDCBA", "1:3:true:FED", "1:1:false:F"]],
  ["literals of 0, 1 and x", `function f(k : integer) return string is variable w : string(8 downto 7) := "dn"; begin if k = 0 then return "01"; elsif k = 1 then return "x"; end if; return w; end;
function g(k : integer; x : string) return string is begin if k = 0 then return "10"; end if; return x; end;
begin
process variable s : string(1 to 6) := "abcdef"; begin
wait for 1 ns;
report b(f(0));
report b(f(1));
report b(f(2));
report b(g(0, s(3 to 5)));
report b(g(1, s(3 to 5)));
wait;
end process;
end;`,
    ["1:2:true:01", "1:1:true:x", "8:7:false:dn", "1:2:true:10", "3:5:true:cde"]],
];
for (const [what, text, want] of EITHER) test(`#12196 either way: ${what}`, () => assert.deepEqual(run(HEAD + text), want));

test('#12270 a literal of 0, 1, x, z or - that a string function returns is its text', () => {
  assert.deepEqual(run(`entity tb is end;
architecture a of tb is
function f(k : integer) return string is begin if k = 0 then return "01"; elsif k = 1 then return "x"; elsif k = 2 then return "0" & "1"; end if; return "zz-"; end;
begin
process begin
wait for 1 ns;
for k in 0 to 3 loop report f(k) & "."; report f(k); end loop;
if f(0) = "01" then report "eq"; end if;
wait;
end process;
end;`), ["01.", "01", "x.", "x", "01.", "01", "zz-.", "zz-", "eq"]);
  assert.deepEqual(run(`entity tb is end;
architecture a of tb is
function one return string is begin return "1"; end;
function b(x : bit) return string is begin if x = '1' then return "1"; end if; return "0"; end;
function c(x : integer) return string is begin return "0" & integer'image(x); end;
function d(x : bit) return string is begin case x is when '0' => return "00"; when '1' => return "11"; end case; end;
function e(x : string) return string is begin return "1" & x & '0'; end;
function g(x : string) return string is begin return "1" & "0" & x; end;
function h return string is begin return ('1', '0'); end;
constant k : string := "01"; constant k2 : string := "0" & "1";
begin
process begin
wait for 1 ns;
report one; report b('1') & b('0'); report c(7); report d('1') & d('0'); report e("01"); report g("01"); report k & k2; report h;
wait;
end process;
end;`), ["1", "10", "07", "1100", "1010", "1001", "0101", "10"]);
});

test('#12270 qualified, string\'("1"), through a constant, of H, L and X alone, and joined to another', () => {
  assert.deepEqual(run(`entity tb is end;
architecture a of tb is
function bad(b : bit) return string is begin if b = '1' then return "1"; end if; return "0"; end;
function q(b : bit) return string is begin if b = '1' then return string'("1"); end if; return string'("0"); end;
function c(b : bit) return string is constant one : string := "1"; constant zero : string := "0"; begin if b = '1' then return one; end if; return zero; end;
function hx(b : bit) return string is begin if b = '1' then return "X"; end if; return "L"; end;
function w(b : bit) return string is begin if b = '1' then return "HL"; end if; return "high"; end;
function t(b : bit) return string is begin return "1" & "A"; end;
function qq(k : integer) return string is begin if k = 0 then return string'("01"); elsif k = 1 then return string'("x"); elsif k = 2 then return string'("0" & "1"); end if; return string'("zz-"); end;
begin
process begin
wait for 1 ns;
report "bad " & bad('1') & " " & bad('0'); report "q " & q('1') & " " & q('0'); report "c " & c('1') & " " & c('0'); report "hx " & hx('1') & " " & hx('0'); report "w " & w('1') & " " & w('0'); report "t " & t('1');
for k in 0 to 3 loop report qq(k); end loop;
if q('1') = "1" then report "eq"; end if;
wait;
end process;
end;`), ['bad 1 0', 'q 1 0', 'c 1 0', 'hx X L', 'w HL high', 't 1A', '01', 'x', '01', 'zz-', 'eq']);
});

test('#12270 the circuit: the netlist gives the strings their text and their length, no warnings', { timeout: 300000 }, async () => {
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (a : in std_logic_vector(3 downto 0); y, z : out std_logic_vector(7 downto 0)); end;
architecture r of t is
function f(b : boolean) return string is begin if b then return "1"; end if; return "01"; end;
function n(s : string) return integer is begin if s = "1" then return 1; elsif s = "01" then return 2; end if; return 7; end;
begin
y <= std_logic_vector(to_unsigned(n(f(true)) * 16 + n(f(false)), 8));
g : if f(true) = "1" generate z <= std_logic_vector(to_unsigned(f(true)'length * 16 + f(false)'length, 8)); end generate;
h : if f(true) /= "1" generate z <= x"FF"; end generate;
end;`;
  const d = elaborate(compile(sources(text)), 't');
  assert.deepEqual(d.diags.map(x => x.message), []);
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode });
  assert.deepEqual(r.warnings, []);
  const out = runCells(readYosysJson(r.files[`${r.top}.json`], { top: r.top }), { clocks: [], sim: {}, stim: [{ a: 0n }, { a: 15n }], outs: ['y', 'z'] });
  assert.deepEqual(out.map(o => [o.y, o.z].map(s => [s.v, s.x])), [[[0x12n, 0n], [0x12n, 0n]], [[0x12n, 0n], [0x12n, 0n]]]);
});

test('#12196 a variable with the range of one that goes either way is refused, in Portuguese too', () => {
  const message = "the range of 'x', a string numbered upwards or downwards as it runs, is not supported here";
  assert.deepEqual([...new Set(hdlCheck({ path: 't.vhd', sources: sources(HEAD + `function m(k : integer) return string is variable u : string(3 to 5) := "ups"; variable w : string(8 downto 6) := "dwn"; begin if k = 0 then return u; elsif k = 1 then return w; end if; return "z"; end;
function r(x : string) return string is variable v : string(x'range) := x; begin return v; end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3;
begin
wait for 1 ns;
report b(r(m(0)));
report b(r(m(1)));
wait;
end process;
end;`), lint: false }).diags.map(d => `${d.severity}: ${d.message}`))], [`error: ${message}`]);
  assert.equal(hdlText(message), "a gama de 'x', uma cadeia numerada a subir ou a descer conforme corre, não é suportada aqui");
});

test('#12196 an index outside the returned bounds stops the simulation, as of any string', () => {
  const log = run(`${HEAD}function first(x : string) return character is begin return x(1); end;
begin process variable s : string(1 to 6) := "abcdef"; begin report character'image(first(same(s(1 to 3)))); report character'image(first(same(s(3 to 5)))); wait; end process; end;`);
  assert.equal(log[0], "'a'");
  assert.match(log[1], /^error .*1/);
});
