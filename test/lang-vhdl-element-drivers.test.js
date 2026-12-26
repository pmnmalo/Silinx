// VHDL's records and arrays with several drivers: each element is resolved among its own (#11176), a bus kept in a record. The
// values are GHDL 6.1.0's (--std=93), its 'U' an 'X' here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { outW } from './lang-util.js';

const LIBS = 'library ieee; use ieee.std_logic_1164.all;\n';
const PACK = `${LIBS}package p is
  type bus_t is record req, ack : std_logic; data : std_logic_vector(3 downto 0); end record;
  type m_t is array (0 to 1) of std_logic_vector(1 downto 0); type q_t is array (0 to 1) of bus_t;
  constant IDLE : bus_t := ('Z', 'Z', "ZZZZ");
  function s(v : std_logic_vector) return string; function s(b : bus_t) return string;
end;
package body p is
  function s(v : std_logic_vector) return string is variable r : string(1 to v'length); variable j : integer := 1;
    begin for i in v'range loop r(j) := std_logic'image(v(i))(2); j := j + 1; end loop; return r; end;
  function s(b : bus_t) return string is begin return s(b.req & b.ack) & "." & s(b.data); end;
end;
`;
const USE = `${LIBS}use work.p.all;\n`;
const tb = (decls, body) => `${PACK}${body.units ?? ''}${USE}entity tb is end;\narchitecture a of tb is\n${decls}\nbegin\n${body.text ?? body}\nend;`;

test('#11176 a record, an array of vectors and an array of records: each element resolved among its drivers, one event a delta', () => {
  assert.deepEqual(outW(tb(`signal r : bus_t := IDLE; signal m : m_t := (others => "ZZ"); signal q : q_t := (others => IDLE);
  signal i : integer range 0 to 1 := 1; signal nr, nm : integer := 0;`, `
  process begin r.req <= '1'; m(0) <= "11"; q(0).data <= "0000"; wait for 10 ns; r.req <= 'Z'; m(0) <= "ZZ"; q(0) <= IDLE; wait; end process;
  process begin r.req <= 'Z'; r.data(2) <= 'H'; m(0) <= "Z0"; q(i).data(1) <= '1'; wait; end process;
  process begin r.data(3 downto 2) <= "0Z"; wait for 20 ns; r.data(2) <= '0'; wait; end process;
  process (r) begin nr <= nr + 1; end process; process (m) begin nm <= nm + 1; end process;
  process begin wait for 1 ns; for k in 0 to 2 loop
    report s(r) & " " & s(m(0)) & "," & s(m(1)) & " " & s(q(0)) & "," & s(q(1)) & " " & integer'image(nr) & " " & integer'image(nm); wait for 10 ns;
  end loop; wait; end process;`)), ['1Z.0HZZ 1X,ZZ ZZ.0000,ZZ.ZZ1Z 2 2', 'ZZ.0HZZ Z0,ZZ ZZ.ZZZZ,ZZ.ZZ1Z 3 3', 'ZZ.00ZZ Z0,ZZ ZZ.ZZZZ,ZZ.ZZ1Z 4 3']);
});

test('#11176 an inout port on a field of a record: the unit reads what the other drives', () => {
  const units = `${USE}entity master is port (b : inout std_logic_vector(3 downto 0); req : out std_logic; ack : in std_logic); end;
architecture a of master is begin process begin req <= '0'; b <= "ZZZZ"; wait for 2 ns; req <= '1'; b <= "1010"; wait until ack = '1'; b <= "ZZZZ"; req <= '0'; wait; end process; end;
${USE}entity slave is port (b : inout std_logic_vector(3 downto 0); req : in std_logic; ack : out std_logic); end;
architecture a of slave is signal k : std_logic_vector(3 downto 0); begin process begin ack <= '0'; b <= "ZZZZ"; wait until req = '1'; k <= b; wait for 1 ns; ack <= '1'; wait until req = '0'; b <= not k; wait; end process; end;
`;
  assert.deepEqual(outW(tb('signal z : bus_t := IDLE;', { units, text: `u : entity work.master port map (z.data, z.req, z.ack); v : entity work.slave port map (z.data, z.req, z.ack);
  process (z) begin report s(z); end process;` })), ['XX.XXXX', '00.ZZZZ', '10.1010', '11.1010', '01.ZZZZ', '01.0101']);
});

test('#11176 inout ports on a whole element of an array of records, and on bits of its fields', () => {
  const units = `${USE}entity dev is port (b : inout bus_t; go : in std_logic); end;
architecture a of dev is begin b.ack <= 'Z'; b.req <= go; b.data <= "01ZZ" when go = '1' else "ZZZZ"; end;
${USE}entity cell is port (b : inout std_logic; go, d : in std_logic; seen : out std_logic); end;
architecture a of cell is begin b <= d when go = '1' else 'Z'; seen <= b; end;
`;
  assert.deepEqual(outW(tb("signal q : q_t := (others => IDLE); signal g0, g1, d, s0, s1, s2 : std_logic := '0';", { units, text: `
  u0 : entity work.dev port map (q(0), g0); u1 : entity work.dev port map (q(1), g1); u2 : entity work.dev port map (q(1), g0);
  c0 : entity work.cell port map (q(0).data(1), g1, d, s0); c1 : entity work.cell port map (q(0).data(1), g0, d, s1); c2 : entity work.cell port map (q(1).ack, g0, d, s2);
  q(1).data(3 downto 1) <= "HHH";
  process begin for i in 0 to 7 loop
    if i mod 2 = 1 then g0 <= '1'; else g0 <= '0'; end if; if (i / 2) mod 2 = 1 then g1 <= '1'; else g1 <= '0'; end if; if i / 4 = 1 then d <= '1'; else d <= '0'; end if;
    wait for 1 ns; report s(q(0)) & " " & s(q(1)) & " " & s(s0 & s1 & s2); end loop; wait; end process;` })),
  ['0Z.ZZZZ 0Z.HHHZ ZZZ', '1Z.010Z X0.01HZ 000', '0Z.ZZ0Z XZ.01HZ 00Z', '1Z.010Z 10.01HZ 000', '0Z.ZZZZ 0Z.HHHZ ZZZ', '1Z.011Z X1.01HZ 111', '0Z.ZZ1Z XZ.01HZ 11Z', '1Z.011Z 11.01HZ 111']);
});

test('#11176 a process drives the elements that it may assign from the start: all of them where the index is not a constant', () => {
  const starts = target => outW(tb('signal m : m_t := (others => "0Z"); signal k : integer range 0 to 1 := 0; signal never : std_logic := \'0\';', `
  process begin m <= ("10", "10"); wait; end process;
  process (never) begin if never = '1' then ${target} end if; end process;
  process begin wait for 1 ns; report s(m(0)) & "," & s(m(1)); wait; end process;`));
  assert.deepEqual(['m(0) <= "11";', 'm(1)(1) <= \'1\';', 'm(k) <= "11";', 'm(1)(k) <= \'1\';', 'm(0)(0) <= \'1\';'].map(t => starts(t)[0]), ['X0,10', '10,X0', 'X0,X0', '10,X0', '10,10']);
});

test('#11176 a memory and an array filled by a generate, a driver for each element, keep none of their own', () => {
  const at = body => {
    const d = elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text: tb('signal m : m_t := (others => "ZZ"); signal c, d : std_logic := \'0\'; signal k : integer range 0 to 1 := 0;', body) }]), 'tb');
    assert.deepEqual(d.diags, []);
    new Simulator(d);
    return !!d.signals.find(s => s.name === 'm').parts;
  };
  assert.equal(at('process (c) begin if rising_edge(c) then m(k) <= d & d; end if; end process;'), false);
  assert.equal(at('g : for i in 0 to 1 generate process (c) begin if rising_edge(c) then m(i) <= d & d; end if; end process; end generate;'), false);
  assert.equal(at("m(0)(0) <= d; m(0)(1) <= c; m(1) <= \"00\";"), false);
  assert.equal(at("m(0) <= \"0Z\"; m(0)(0) <= c;"), true);
});
