// VHDL's edge functions and signal attributes of a part of a signal (#11310): a record's field, an array's element, a bit of a
// field. The values are GHDL 6.1.0's. A clock and an asynchronous reset kept in a record or in an array, synthesized: the
// simulation against the netlist. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { hdlToCSafe } from '../core/hdl-c.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const TYPES = `type r_t is record c, d : std_logic; end record; type m_t is array (0 to 1) of std_logic; type ra_t is array (1 to 2) of r_t;
  type big_t is record v : std_logic_vector(1 downto 0); n : integer; r : r_t; end record;`;
// (c and the bits beside it: d's at 1, 3, 5… ns, c's at 2, 6, 10, 14, 18 ns)
const bench = (process) => `library ieee; use ieee.std_logic_1164.all;
entity tb is end; architecture a of tb is ${TYPES}
  signal s : r_t := ('0', '0'); signal m : m_t := ('0', '0'); signal ra : ra_t := (others => ('0', '0')); signal b : big_t := ("00", 0, ('0', '0'));
  signal v : std_logic_vector(1 downto 0) := "00";
  procedure up(signal c : in std_logic; variable n : inout integer) is begin if rising_edge(c) then n := n + 1; end if; end procedure;
begin
  process begin
    for i in 1 to 9 loop
      wait for 1 ns; s.d <= not s.d; m(0) <= not m(0); ra(1).c <= not ra(1).c; b.n <= i; b.v(0) <= not b.v(0); v(0) <= not v(0);
      wait for 1 ns;
      if i mod 2 = 1 then s.c <= not s.c; m(1) <= not m(1); ra(2).c <= not ra(2).c; b.v(1) <= not b.v(1); b.r.d <= not b.r.d; v(1) <= not v(1); end if;
    end loop;
    wait;
  end process;
  ${process}
end;`;
const count = (conds) => bench(`process (s, m, ra, b) variable n : integer := 0; begin ${conds} end process;`);

test('#11310 rising_edge, falling_edge, \'event, \'stable, \'last_value of a field, an element, a bit of a field; through a signal parameter', () => {
  for (const x of ['s.c', 'm(1)', 'ra(2).c', 'b.v(1)', 'b.r.d']) for (const [cond, n] of [[`rising_edge(${x})`, 3], [`falling_edge(${x})`, 2], [`${x}'event and ${x} = '1'`, 3], [`not ${x}'stable and ${x} = '1'`, 3], [`${x}'event and ${x}'last_value = '0'`, 3]]) {
    assert.deepEqual(outW(count(`if ${cond} then n := n + 1; end if; if now = 18 ns then report integer'image(n); end if;`)), [String(n)], cond);
  }
  assert.deepEqual(outW(count("up(s.c, n); up(m(1), n); if now = 18 ns then report integer'image(n); end if;")), ['6']);
  assert.deepEqual(outW(count("if b.v'event then n := n + 1; end if; if b.n'event then n := n + 100; end if; if b.r'event then n := n + 10000; end if; if now = 18 ns then report integer'image(n); end if;")), ['50914']);
});

test('#11310 \'last_event, \'stable(T) and \'last_value are the part\'s own, not the signal\'s', () => {
  assert.deepEqual(outW(bench(`process begin wait for 8500 ps;
    report time'image(s.c'last_event) & " " & time'image(m(1)'last_event) & " " & time'image(v(1)'last_event) & " " & boolean'image(s.c'stable(2 ns)) & " " & boolean'image(s.c'stable(3 ns)) & " " & integer'image(b.n'last_value) & std_logic'image(b.v(0)'last_value);
    wait; end process;`)), ["2500 ps 2500 ps 2500 ps true false 3'1'"]);
  assert.deepEqual(outW(bench("process begin wait until rising_edge(s.c); report time'image(now); end process;")), ['2 ns', '10 ns', '18 ns']);
});

test('#11310 what is no signal, and an edge of more than a bit, are errors as before', () => {
  const errors = (p) => diags(bench(p)).map((d) => `${d.severity}: ${d.message}`);
  assert.deepEqual(errors("process (s) variable x : r_t; begin if rising_edge(x.c) then null; end if; end process;"), ['error: rising_edge requires a signal']);
  assert.deepEqual(errors("process (s) variable x : m_t; begin if x(1)'event then null; end if; end process;"), ["error: 'event requires a signal"]);
});

const CLOCKED = [
  ['a record', 'type r_t is record c, r : std_logic; v : std_logic_vector(1 downto 0); end record;', 's.c', 's.r', 's.c <= clk; s.r <= rst; s.v <= d(1 downto 0);'],
  ['an array', 'type r_t is array (0 to 1) of std_logic;', 's(1)', 's(0)', 's(1) <= clk; s(0) <= rst;'],
  ['a vector in a record', 'type r_t is record v : std_logic_vector(3 downto 0); n : std_logic; end record;', 's.v(2)', 's.v(0)', "s.v <= '0' & clk & '0' & rst; s.n <= '1';"],
];
const files = ([, type, ck, rs, given], cond, reset = true) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (clk, rst : in std_logic; d : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end;
architecture a of t is ${type} signal s : r_t; begin ${given}
  process (${ck}, ${rs}) begin ${reset ? `if ${rs} = '1' then q <= "0101"; els` : ''}if ${cond(ck)} then q <= d; end if; end process;
end;` }];
const RISING = (c) => `rising_edge(${c})`, EVENT = (c) => `${c}'event and ${c} = '1'`;

test('#11310 a clock and a reset kept in a record or in an array: the netlist does as the simulation, no warnings', { timeout: 600000 }, async () => {
  for (const row of CLOCKED) for (const cond of [RISING, EVENT]) {
    const sources = files(row, cond), f = flowFrontEnd(sources, 't');
    assert.deepEqual([f.errors, f.warnings ?? []], [[], []], row[0]);
    const r = await diffSynth({ name: row[0], sources, top: 't', sim: { cycles: 60 } });
    // (Yosys's own, of any small array)
    const warnings = row[0] === 'an array' ? ['Warning: Replacing memory \\s with list of registers. See t_syn.v:13'] : [];
    assert.deepEqual([r.status, r.mismatch ?? null, r.warnings, !!r.idle], ['pass', null, warnings, false], `${row[0]}: ${r.reason ?? ''}`);
  }
});

test('#11310 the C model of a design whose clock is a part of a signal: refused, not another clock\'s', () => {
  const r = hdlToCSafe(designOf(files(CLOCKED[0], RISING, false), 't'));
  assert.match(JSON.stringify(r), /a clock that is a part of 's': a C model has a clock of its own/);
});
