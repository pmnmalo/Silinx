// An aggregate's elements that are records or arrays are copies (#10458): an array given (e, i(0)) kept the record e itself,
// so that a later write to one of e's fields changed the array too. VHDL's signals and variables, records in records, and
// SystemVerilog's assignment patterns of unpacked arrays, against values worked out by hand; no errors, no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { simulate } from '../core/compile.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (an assignment pattern's module is loaded with the classes, as the app's compiles await them, #12025)

function run(source) {
  const r = simulate([source], 'tb');
  assert.deepEqual([...r.errors, ...(r.design?.diags ?? [])].map((e) => e.message), []);
  return r.sim.log.map((l) => l.text.match(/<(.*)>/)?.[1]).filter((t) => t !== undefined).join(' ');
}
const vhdl = (process) => ({ path: 'tb.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
entity tb is end;
architecture sim of tb is
  type rec is record p, n : integer; end record;
  type recs is array (0 to 2) of rec;
  type wrap is record r : rec; n : integer; end record;
  type pair is array (0 to 1) of integer;
  type grid is array (0 to 1) of pair;
  signal e : rec := (1, 2);
  signal h : pair := (3, 4);
  signal i : recs;
  signal w : wrap;
  signal g : grid;
begin
  ${process}
end;
` });
const signals = (body) => vhdl(`process begin ${body} wait; end process;`);
const variables = (body) => vhdl(`process
    variable e : rec := (1, 2); variable h : pair := (3, 4); variable i : recs := ((5, 5), (6, 6), (7, 7)); variable w : wrap; variable g : grid;
  begin ${body} wait; end process;`);
const W = 'wait for 1 ns;', say = (...v) => `report "<" & ${v.map((x) => `integer'image(${x})`).join(' & " " & ')} & ">";`;

const FORMS = {
  'a signal: an array of records': [signals(`i <= (e, i(0), e); ${W} e.p <= 9; ${W} ${say('i(0).p', 'i(2).p', 'e.p')}`), '1 1 9'],
  'a signal: named and others': [signals(`i <= (1 => e, others => e); ${W} e.n <= 9; ${W} ${say('i(0).n', 'i(1).n', 'i(2).n')}`), '2 2 2'],
  'a signal: written after, the record as it was': [signals(`i <= (e, e, e); ${W} i(0).p <= 9; ${W} ${say('i(0).p', 'i(1).p', 'e.p')}`), '9 1 1'],
  'a signal: a record in a record': [signals(`w <= (r => e, n => 5); ${W} e.p <= 9; ${W} ${say('w.r.p', 'w.r.n', 'w.n')}`), '1 2 5'],
  'a signal: an array of arrays': [signals(`g <= (h, h); ${W} h(1) <= 9; ${W} ${say('g(0)(1)', 'g(1)(1)', 'g(1)(0)')}`), '4 4 3'],
  'a variable: an array of records': [variables(`i := (e, i(0), i(1)); e.p := 9; ${say('i(0).p', 'i(1).p', 'i(2).p')}`), '1 5 6'],
  'a variable: shifted twice through the same record': [variables(`i := (e, i(0), i(1)); e := (8, 8); i := (e, i(0), i(1)); e.p := 9; ${say('i(0).p', 'i(1).p', 'i(2).p')}`), '8 1 5'],
  'a variable: a record in a record': [variables(`w := (e, 5); e.n := 9; ${say('w.r.p', 'w.r.n')}`), '1 2'],
  'a variable: an array of arrays': [variables(`g := (others => h); h(0) := 9; ${say('g(0)(0)', 'g(1)(0)')}`), '3 3'],
  'SystemVerilog, an array of arrays': [{ path: 'tb.sv', text: `module tb;
  typedef int pair [0:1];
  pair h; pair g [0:1];
  initial begin h = '{3, 4}; g = '{h, h}; h[1] = 9; #1 $display("<%0d %0d %0d>", g[0][1], g[1][1], h[1]); end
endmodule
` }, '4 4 9']
};
for (const [name, [source, expected]] of Object.entries(FORMS)) {
  test(`#10458 an aggregate's records and arrays are copies: ${name}`, () => assert.equal(run(source), expected));
}
