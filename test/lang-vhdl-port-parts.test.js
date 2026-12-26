// VHDL's ports connected to parts of a signal: they change it once a delta (#11145), and an input one has its value before the
// processes run (#11175). The events are GHDL 6.1.0's (--std=93), its 'U' an 'X' here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const LIBS = 'library ieee; use ieee.std_logic_1164.all;\n';
const STR = `function str(v : std_logic_vector) return string is variable r : string(1 to v'length); variable j : integer := 1;
  begin for i in v'range loop r(j) := std_logic'image(v(i))(2); j := j + 1; end loop; return r; end;`;
const EVENTS = 'process (s) begin report time\'image(now) & " " & str(s); end process;';
const times = lines => lines.map(l => l.replace(/^0 ?\w+ /, '0 ').replace(/^(\d+)000 ps /, '$1 ns '));

const PARTS = `${LIBS}entity b is generic (on1 : std_logic; dly : time := 0 ns); port (s : in std_logic; y : out std_logic); end;
architecture a of b is begin process (s) begin if s = on1 then y <= '1' after dly; else y <= 'Z' after dly; end if; end process; end;
${LIBS}entity b2 is generic (on1 : std_logic); port (s : in std_logic; y : out std_logic_vector(1 downto 0)); end;
architecture a of b2 is begin process (s) begin if s = on1 then y <= "11"; else y <= "ZZ"; end if; end process; end;
${LIBS}entity w is generic (on1 : std_logic); port (s : in std_logic; y : out std_logic_vector(1 downto 0)); end;
architecture a of w is begin u : entity work.b generic map (on1) port map (s, y(0)); y(1) <= '0'; end;
`;
const parts = (body, high = 1, init = '') => times(outW(`${PARTS}${LIBS}entity tb is end;
architecture a of tb is
  ${STR}
  signal x : std_logic := '0'; signal s : std_logic_vector(${high} downto 0)${init};
begin
  process begin wait for 10 ns; x <= '1'; wait for 10 ns; x <= '0'; wait; end process;
  ${body}
  ${EVENTS}
end;`));

test('#11145 two output ports on one bit: no event when its resolved value is the same', () => {
  const u = "u : entity work.b generic map ('0') port map (x, s(0)); ", v = "v : entity work.b generic map ('1') port map (x, s(0));";
  assert.deepEqual(parts(u + v), ['0 XX', '0 X1']);
  assert.deepEqual(parts(u + v, 1, ' := "ZZ"'), ['0 ZX', '0 Z1']);
  assert.deepEqual(parts(`${u}process (x) begin if x = '1' then s(0) <= '1'; else s(0) <= 'Z'; end if; end process;`), ['0 XX', '0 X1']);
  assert.deepEqual(parts(`${u}v : entity work.b generic map ('1', 1 ns) port map (x, s(0));`), ['0 XX', '1 ns X1', '10 ns XZ', '11 ns X1']);
});

test('#11145 ports of overlapping slices, and ports at two depths: one event a delta', () => {
  assert.deepEqual(parts("u : entity work.b2 generic map ('0') port map (x, s(1 downto 0)); v : entity work.b2 generic map ('1') port map (x, s(2 downto 1));", 2), ['0 XXX', '0 Z11', '10 ns 11Z', '20 ns Z11']);
  assert.deepEqual(parts("u : entity work.w generic map ('0') port map (x, s); v : entity work.b generic map ('1') port map (x, s(0));"), ['0 XX', '0 01']);
});

test('#11175 an input port connected to a bit changes with it: a clock and its data in one delta are read together', () => {
  assert.deepEqual(outW(`${LIBS}entity ff is port (c, d : in std_logic); end;
architecture a of ff is begin process (c) begin if c = '1' then report "d = " & std_logic'image(d); end if; end process; end;
${LIBS}entity tb is end; architecture a of tb is signal g : std_logic_vector(1 downto 0) := "00"; signal c : std_logic := '0'; begin
  process begin wait for 10 ns; c <= '1'; g <= "11"; wait; end process;
  u : entity work.ff port map (c, g(1)); v : entity work.ff port map (g(0), g(1));
end;`), ["d = '1'", "d = '1'"]);
});

// (a pad three entities deep, on a bit of a bus: b follows d while en is '1'; what each simulator shows of the bus and of the pad's reading, and
// how many times the bus changed)
const CHAIN = `${LIBS}entity leaf is port (en, d : in std_logic; b : inout std_logic; r : out std_logic); end;
architecture a of leaf is begin b <= d when en = '1' else 'Z'; r <= b; end;
${['mid leaf', 'pad mid'].map(x => x.split(' ')).map(([e, of]) => `${LIBS}entity ${e} is port (en, d : in std_logic; b : inout std_logic; r : out std_logic); end;
architecture a of ${e} is begin u : entity work.${of} port map (en, d, b, r); end;`).join('\n')}
`;
const SAY = 'report str(s) & " " & std_logic\'image(r0)(2) & std_logic\'image(r1)(2) & " " & integer\'image(n);';

test("#11148 a tri-state bus whose drivers all start at 'Z', one of them taking it later, with inout ports three entities deep on its bits", () => {
  assert.deepEqual(outW(`${CHAIN}${LIBS}entity tb is end;
architecture a of tb is
  ${STR}
  signal s : std_logic_vector(3 downto 0) := (others => 'Z'); signal e0, e1, d, all1, r0, r1 : std_logic := '0'; signal n : integer := 0;
begin
  u0 : entity work.pad port map (e0, d, s(0), r0);
  u1 : entity work.pad port map (e1, d, s(1), r1);
  process (all1) begin if all1 = '1' then s <= "0101"; else s <= (others => 'Z'); end if; end process;
  process begin s <= (others => 'Z'); wait for 5 ns; s(3) <= '1'; wait; end process;
  process (s) begin n <= n + 1; end process;
  process begin
    wait for 1 ns; ${SAY}
    e0 <= '1'; d <= '1'; wait for 1 ns; ${SAY}
    e1 <= '1'; d <= '0'; wait for 1 ns; ${SAY}
    all1 <= '1'; wait for 1 ns; ${SAY}
    e0 <= '0'; e1 <= '0'; wait for 1 ns; ${SAY}
    all1 <= '0'; wait for 1 ns; ${SAY}
    wait;
  end process;
end;`), ['ZZZZ ZZ 2', 'ZZZ1 1Z 3', 'ZZ00 00 4', '010X X0 5', '0101 10 6', '1ZZZ ZZ 8']);
});
