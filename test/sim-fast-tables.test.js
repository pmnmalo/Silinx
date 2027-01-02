// A constant table's plain numbers are made once and kept with the table, whatever the number of places that read it, in all the processes that do
// (#11923): one of 65,536 bytes read at 1,000 places made a simulation start 0.8 s late.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { walk } from '../packages/silinx-hdl/src/bound-walk.js';

const PLACES = 40;
const TEXT = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
package p is
  type tab is array (0 to 63) of unsigned(7 downto 0);
  function squares return tab;
  constant T : tab := squares;
end;
package body p is
  function squares return tab is variable r : tab; begin for i in tab'range loop r(i) := to_unsigned(i * i mod 256, 8); end loop; return r; end;
end;
library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all; use work.p.all;
entity t is end;
architecture x of t is
  signal i : integer range 0 to 63 := 0; signal a, b : unsigned(7 downto 0) := (others => '0');
begin
  one : process (i) variable v : unsigned(7 downto 0); begin
    v := (others => '0');
${Array.from({ length: PLACES }, (_, k) => `    v := v + T((i + ${k}) mod 64);`).join('\n')}
    a <= v;
  end process;
  two : process (i) begin b <= T(i) xor T(63 - i); end process;
  process begin
    for k in 0 to 63 loop i <= k; wait for 1 ns; report integer'image(to_integer(a)) & " " & integer'image(to_integer(b)); end loop;
    wait;
  end process;
end;
`;
// a run, and how many times a table of its processes was converted; how many tables there are
function run(options) {
  const lib = compile([{ path: 't.vhd', lang: 'vhdl', text: TEXT }]), d = elaborate(lib, 't'), tables = new Set();
  assert.deepEqual([...lib.errors, ...d.diags].map(m => m.message), [], 'no errors, no warnings');
  for (const p of d.procs) walk(p.body, x => { if (x.k === 'c' && Array.isArray(x.val) && x.val.length === 64) tables.add(x.val); });
  let made = 0;
  for (const t of tables) Object.defineProperty(t, 'map', { value: function (...a) { made++; return Array.prototype.map.apply(this, a); } });
  const sim = new Simulator(d, options);
  sim.run(1e9);
  return { made, tables: tables.size, log: sim.log.map(l => l.text), fast: sim.rts.reduce((n, r) => n + (r.fast?.made ?? 0), 0) };
}

test('#11923 a constant table is made numbers once, whatever the places and the processes that read it', () => {
  const on = run({}), by = run({ numbers: false });
  assert.equal(on.tables, 1, 'one table, shared by the places that read it');
  assert.equal(on.fast, 126, 'both processes ran on numbers at each of the 63 changes');
  assert.equal(on.made, 1);
  assert.equal(by.made, 0, 'the interpreter makes none');
  // the values: the interpreter's, and those worked out here
  const sq = k => (k * k) % 256, want = Array.from({ length: 64 }, (_, i) => `${Array.from({ length: PLACES }, (_, k) => sq((i + k) % 64)).reduce((x, y) => x + y) % 256} ${sq(i) ^ sq(63 - i)}`);
  assert.deepEqual(on.log, by.log);
  assert.equal(on.log.length, 64);
  want.forEach((w, k) => assert.ok(on.log[k].includes(w), `${on.log[k]}: ${w}`));
});
