// VHDL-2008's matching operators ?= and ?/=, and numeric_std's std_match, on every pair of std_logic values (#9708): a
// '-' matches anything wherever it comes from (a literal, a signal, a variable, a slice, a concatenation, a file's line),
// and nothing else does. Compared with the standard's tables, written out here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { out, vhd, vproc } from './lang-util.js';

const CH = 'UX01ZWLH-';
// IEEE 1076-2008 9.2.3's table of ?= (its U results X: Silinx's std_logic has no U)
const EQ = ['XXXXXXXX1', 'XXXXXXXX1', 'XX10XX101', 'XX01XX011', 'XXXXXXXX1', 'XXXXXXXX1', 'XX10XX101', 'XX01XX011', '111111111'];
// numeric_std's MATCH_TABLE
const MATCH = ['FFFFFFFFT', 'FFFFFFFFT', 'FFTFFFTFT', 'FFFTFFFTT', 'FFFFFFFFT', 'FFFFFFFFT', 'FFTFFFTFT', 'FFFTFFFTT', 'TTTTTTTTT'];
const NOT = { 0: '1', 1: '0', X: 'X' };

test('#9708 ?=, ?/= and std_match of every pair of std_logic values: literals, variables, a literal and a variable', () => {
  const lines = [], want = [];
  for (const [i, a] of [...CH].entries()) {
    lines.push(`a := '${a}';`);
    for (const [j, b] of [...CH].entries()) {
      const e = EQ[i][j], m = MATCH[i][j] === 'T';
      for (const [x, y] of [[`'${a}'`, `'${b}'`], ['a', 'b'], ['a', `'${b}'`], [`'${a}'`, 'b']]) {
        lines.push(`b := '${b}'; y := std_logic'(${x}) ?= std_logic'(${y}); z := std_logic'(${x}) ?/= std_logic'(${y}); report std_logic'image(y) & std_logic'image(z) & boolean'image(std_match(std_logic'(${x}), std_logic'(${y})));`);
        want.push(`'${e}''${NOT[e]}'${m}`);
      }
    }
  }
  assert.deepEqual(out(vproc(lines.join('\n'), 'variable a, b, y, z : std_logic;')), want);
});

const IMG = "function img(b : std_logic) return string is begin return std_logic'image(b); end function;";

test('#9708 a - kept by a signal, a slice, a concatenation, an aggregate, a resize of the vector; dropped by an operator', () => {
  const r = out(vhd(`
  s <= "1-0"; w <= s & "--"; d(1) <= '-'; d(0) <= '1';
  process
    variable v : std_logic_vector(2 downto 0) := "000";
    type mem_t is array (0 to 1) of std_logic_vector(2 downto 0);
    variable m : mem_t := (others => "0-0");
  begin
    wait for 1 ns;
    report img(h ?= s) & img(s ?= h) & boolean'image(std_match(h, s)) & img(k ?= s);
    report img(h ?= ('1' & '-' & h(0))) & img(w ?= "11011") & img(w(3 downto 1) ?= "010");
    v(2 downto 1) := s(1 downto 0); report to_string(v) & img(v ?= "100") & img(v ?= "110");
    v := (others => '-'); report to_string(v) & img(v ?= h);
    report img(m(1) ?= "010") & img(d ?= "11") & img(d ?= "10");
    report img(h ?= "1X0") & img(h ?= "0X0") & img(h ?/= "1X0") & img(h ?/= "0X0") & boolean'image(std_match(h, "1X0"));
    report to_string(s) & to_string(s and "111") & to_string(not s) & to_string(to_x01(s)) & img(h ?= (s and "111"));
    report boolean'image(s = "1-0") & boolean'image(s = "1X0") & boolean'image(s /= "1X0");
    if h ?= "1X0" then report "yes"; elsif h ?/= "1X0" then report "differ"; else report "unknown"; end if;
    wait;
  end process;`, `${IMG} signal h : std_logic_vector(2 downto 0) := "110"; signal k : std_logic_vector(2 downto 0) := "011"; signal s : std_logic_vector(2 downto 0);
  signal w : std_logic_vector(4 downto 0); signal d : std_logic_vector(1 downto 0);`));
  assert.deepEqual(r, ["'1''1'true'0'", "'1''1''0'", "-00'1''0'", "---'1'", "'1''1''0'", "'X''0''X''1'false", "1-01X00X11X0'X'", 'truefalsetrue', 'unknown']);
});

test('#9708 a - driven beside another driver is an X (IEEE 1164\'s resolution table); alone, it stays', () => {
  const r = out(vhd(`
  a <= '-'; b <= '-'; b <= 'Z'; c <= '0'; c <= '-';
  process begin wait for 1 ns; report std_logic'image(a) & std_logic'image(b) & std_logic'image(c) & img(a ?= '1') & img(b ?= '1'); wait; end process;`,
  `${IMG} signal a, b, c : std_logic;`));
  assert.deepEqual(r, ["'-''X''X''1''X'"]);
});

test('#9708 a - read from a line (std_logic_textio), as a test bench\'s expected value', () => {
  const r = out(`library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all; use std.textio.all; use ieee.std_logic_textio.all;
entity tb is end;
architecture sim of tb is begin
  process variable l : line; variable e : std_logic_vector(3 downto 0); begin
    write(l, string'("1-0-")); read(l, e);
    report to_string(e) & boolean'image(std_match(std_logic_vector'("1101"), e)) & boolean'image(std_match(std_logic_vector'("1111"), e)); wait;
  end process;
end;`);
  assert.deepEqual(r, ['1-0-truefalse']);
});
