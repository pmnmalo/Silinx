// A string that a VHDL function returns with no bounds of its own, `return string`, has its value's (#12196), where it was numbered from 1.
// IEEE 1076-1993 7.3.3, 3.2.1. The expected values are GHDL's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { hdlText } from '../web/js/i18n-hdl.js';

const sources = text => [{ path: 't.vhd', lang: 'vhdl', text }];
// (b: a string's left and right bounds, whether it goes upwards, and its text)
const HEAD = `entity tb is end;
architecture a of tb is
function b(x : string) return string is begin return integer'image(x'left) & ":" & integer'image(x'right) & ":" & boolean'image(x'ascending) & ":" & x; end;
function same(x : string) return string is begin return x; end;
`;
function run(text, said = []) {
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: sources(text), lint: false }).diags.map(d => `${d.line} ${d.severity}: ${d.message}`), said);
  const r = simulate(sources(text), 'tb', { until: 1e7 });
  assert.deepEqual([(r.errors ?? []).map(e => e.message), r.design.diags.map(d => `${d.line} ${d.severity}: ${d.message}`)], [[], said]);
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

test('#12196 one that returns some strings upwards and some downwards: numbered from 1, with a warning, in Portuguese too', () => {
  const message = "'m' returns strings numbered upwards and downwards, to and downto: its result is numbered from 1";
  assert.deepEqual(run(`${HEAD}function m(k : integer) return string is variable u : string(3 to 4) := "up"; variable w : string(4 downto 3) := "dn"; begin if k = 0 then return u; end if; return w; end;
begin
process variable s : string(1 to 6) := "abcdef"; variable d : string(6 downto 1) := "ABCDEF"; variable n : integer := 3; 
begin
wait for 1 ns;
report b(m(0));
report b(m(1));
wait;
end process;
end;`, [`5 warning: ${message}`]), ["1:2:true:up", "1:2:true:dn"]);
  assert.equal(hdlText(message), "'m' devolve cadeias numeradas a subir e a descer, to e downto: o seu resultado é numerado a partir de 1");
});

test('#12196 an index outside the returned bounds stops the simulation, as of any string', () => {
  const log = run(`${HEAD}function first(x : string) return character is begin return x(1); end;
begin process variable s : string(1 to 6) := "abcdef"; begin report character'image(first(same(s(1 to 3)))); report character'image(first(same(s(3 to 5)))); wait; end process; end;`);
  assert.equal(log[0], "'a'");
  assert.match(log[1], /^error .*1/);
});
