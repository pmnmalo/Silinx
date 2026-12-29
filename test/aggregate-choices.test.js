// An aggregate with named choices given to a VHDL parameter vector with no range (#11617): its bounds are its choices' (IEEE 1076-1993,
// 7.3.2), the least on the left, as GHDL has them, those of a qualified expression too; and what is refused, with its message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf, same } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const S = 'std_logic_vector', image = "integer'image(x'left) & ' ' & integer'image(x'right) & ' ' & boolean'image(x'ascending) & ' ' & bits(x)";
const design = (stmt) => designOf([{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is end; architecture a of t is signal s : ${S}(3 downto 0) := "0001"; constant c : integer := 4;
function bits(x : ${S}) return string is variable r : string(1 to x'length); variable k : integer := 1; begin
  for i in x'range loop if x(i) = '1' then r(k) := '1'; else r(k) := '0'; end if; k := k + 1; end loop; return r; end;
function f(x : ${S}) return string is begin return ${image}; end;
function u(x : unsigned) return integer is begin return to_integer(x) * 100 + x'left; end;
function g(x, y : ${S}) return string is begin return bits(x) & "/" & bits(y); end;
procedure p(x : in ${S}) is begin report ${image}; end;
begin process begin wait for 1 ns; ${stmt} wait; end process; end;` }], 't');
const said = (d) => [...d.lib.errors, ...d.diags].map((m) => `${m.severity}: ${m.message}`);

test('#11617 the choices give the parameter its bounds', () => {
  for (const [stmt, expected] of [
    ["report f((3 => '1', 2 => '0'));", '2 3 true 01'],
    ['report f((5 downto 2 => s(0)));', '2 5 true 1111'],
    ["report f((2 to 5 => '1'));", '2 5 true 1111'],
    ["report f(x => (3 => '1', 2 => s(1)));", '2 3 true 01'],
    ["report f((1 | 2 => '1', 0 => '0'));", '0 2 true 011'],
    ["report f((7 => '1'));", '7 7 true 1'],
    ["report f((0 to 1 => '1', 5 downto 2 => '0'));", '0 5 true 110000'],
    ["report f((c => '1', c + 1 => '0'));", '4 5 true 10'],
    ["report integer'image(u((3 => '1', 2 => '0')));", '102'],
    ["report g((3 => '1', 2 => '0'), (6 => '1'));", '01/1'],
    ["p((3 => '1', 2 => '0'));", '2 3 true 01'],
    [`report f(${S}'(3 => '1', 2 => '0'));`, '2 3 true 01'],
    // (as before: by position, from 0)
    ["report f((s(3), '1'));", '0 1 true 01'],
  ]) {
    const d = design(stmt), sim = new Simulator(d, {});
    sim.run(5000);
    assert.deepEqual([stmt, said(d), sim.log.map((l) => l.text.split(/: /).at(-1))], [stmt, [], [expected]]);
  }
});
test('#11617 an index with no element, others, and a mix of both forms are refused', () => {
  for (const [actual, message] of [
    ["(3 => '1', 1 => '0')", 'aggregate has no element for index 2'],
    [`${S}'(3 => '1', 1 => '0')`, 'aggregate has no element for index 2'],
    ["(others => '1')", 'aggregate with others needs a constrained target'],
    ["(1 => '1', '0')", 'an aggregate mixes positional and named elements'],
  ]) assert.throws(() => design(`report f(${actual});`), { message }, actual);
});
test('#11617 the synthesis has the same bits', { timeout: 120000 }, async () => {
  const sources = [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (s : in ${S}(3 downto 0); y, z : out ${S}(7 downto 0)); end; architecture a of t is
function f(x : ${S}) return ${S} is variable r : ${S}(7 downto 0) := (others => '0'); begin
  for i in x'range loop r(i) := x(i); end loop; return r; end;
begin
  y <= f((3 => s(0), 2 => s(1), 4 => '1')) xor f((7 downto 6 => s(2)));
  z <= f(${S}'(5 => s(3), 6 => s(0)));
end;` }];
  assert.deepEqual(said(designOf(sources, 't')), []);
  await same(sources, 't', { minBits: 5000 });
  // (against the values by hand)
  const d = designOf(sources, 't'), sim = new Simulator(d, {}), port = Object.fromEntries(d.top.ports.map((p) => [p.name, p.sig]));
  sim.force(port.s, V.fromInt(0b0101n, 4, false));
  sim.run(1000);
  assert.deepEqual([V.toBin(port.y.val), V.toBin(port.z.val), sim.log], ['11011000', '01000000', []]);
});
