// VHDL's drivers. A process that assigns a signal is its driver from the start, at the signal's initial value, on the bits that the
// assignment may reach (#11148). The events are GHDL 6.1.0's (--std=93), its 'U' an 'X' here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const LIBS = 'library ieee; use ieee.std_logic_1164.all;\n';
const STR = `function str(v : std_logic_vector) return string is variable r : string(1 to v'length); variable j : integer := 1;
  begin for i in v'range loop r(j) := std_logic'image(v(i))(2); j := j + 1; end loop; return r; end;`;
const EVENTS = 'process (s) begin report time\'image(now) & " " & str(s); end process;';
const times = lines => lines.map(l => l.replace(/^0 ?\w+ /, '0 ').replace(/^(\d+)000 ps /, '$1 ns '));

// the second driver of s(3 downto 0), beside a process that gives "1111"
const second = (process, init = '') => times(outW(`${LIBS}entity tb is end;
architecture a of tb is
  ${STR}
  constant C : integer := 2; signal k : integer range 0 to 9 := 1; signal s : std_logic_vector(3 downto 0)${init};
  procedure pv(signal x : out std_logic_vector) is begin null; end; procedure pio(signal x : inout std_logic) is begin null; end;
  procedure pb(signal x : out std_logic) is begin x <= '0'; end; procedure pi(signal x : in std_logic_vector) is begin null; end;
begin
  process begin s <= "1111"; wait; end process;
  ${process}
  ${EVENTS}
end;`));
const never = body => `process begin wait; ${body} end process;`;

test('#11148 a process that never reaches its assignment drives the bits it names, at the initial value', () => {
  for (const [body, want] of [["s(1) <= '0';", '11X1'], ["s(C) <= '0';", '1X11'], ['s(C downto C-1) <= "00";', '1XX1'], ["(s(3), s(0)) <= std_logic_vector'(\"00\");", 'X11X'],
    ["s(k) <= '0';", 'XXXX'], ["for i in 2 to 2 loop s(i) <= '0'; end loop;", 'XXXX'], ['pv(s);', 'XXXX'], ['pb(s(1));', '11X1'], ['pio(s(1));', '11X1'], ['pv(s(2 downto 1));', '1XX1'], ['pi(s);', '1111']])
    assert.deepEqual(second(never(body)), ['0 XXXX', ...(want === 'XXXX' ? [] : [`0 ${want}`])], body);
  assert.deepEqual(second(`g : for i in 0 to 1 generate ${never("s(i) <= '0';")} end generate;`), ['0 XXXX', '0 11XX']);
  assert.deepEqual(second("process begin if false then s(1) <= '0'; end if; wait; end process;", ' := "0Z1H"'), ['0 0Z1H', '0 1111']);
  assert.deepEqual(second(never("s(k) <= '0';"), ' := "0Z0Z"'), ['0 0Z0Z', '0 X1X1']);
});

test('#11148 once it assigns, its driver changes on that bit alone', () => {
  assert.deepEqual(second("process begin wait for 5 ns; s(k) <= 'Z'; wait; end process;"), ['0 XXXX', '5 ns XX1X']);
  assert.deepEqual(times(outW(`${LIBS}entity tb is end; architecture a of tb is signal go : std_logic := '0'; signal s : std_logic; begin
  go <= '1' after 10 ns;
  process (go) begin if go = '1' then s <= 'Z'; end if; end process;
  process (go) begin s <= '1'; end process;
  process begin wait for 5 ns; report "5 ns " & std_logic'image(s); wait for 10 ns; report "15 ns " & std_logic'image(s); wait; end process;
end;`)), ["5 ns 'X'", "15 ns '1'"]);
});
