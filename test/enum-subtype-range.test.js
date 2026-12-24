// A subtype of an enumeration, of boolean or of character keeps its range (#10472): `subtype late is colour range green to
// blue` was taken as the whole enumeration, with no message: a signal of it started at the enumeration's first value, and
// its attributes, a loop over it and an array indexed by it had the enumeration's bounds. Simulated against the values that
// IEEE 1076 gives; the netlist from power-up; no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { FAST_SYNTH } from '../packages/silinx-fpga/src/synth-open.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';

const TYPES = `type colour is (red, green, cyan, blue);
  subtype late is colour range green to blue;
  subtype down is colour range blue downto green;
  subtype last is late range blue to blue;
  subtype letter is character range 'a' to 'z';
  subtype yes is boolean range true to true;
  type lates is array (0 to 2) of late;
  type rec is record n : integer; c : late; end record;
  type table is array (late) of integer;`;
function run(body) {
  const r = simulate([{ path: 'tb.vhd', text: `entity tb is end;
architecture sim of tb is
  ${TYPES}
  signal s : late; signal d : down; signal l : last; signal c : letter; signal y : yes; signal w : colour;
  signal i : colour range cyan to blue; signal e : late := cyan; signal a : lates; signal r : rec;
begin
  process
    variable v : late; variable t : table := (7, 8, 9);
  begin ${body} wait; end process;
end;
` }], 'tb');
  assert.deepEqual([...r.errors, ...r.design.diags].map((x) => x.message), []);
  return r.sim.log.map((x) => x.text.match(/<(.*)>/)?.[1]).filter((x) => x !== undefined).join(' ');
}
const say = (x) => `report "<" & ${x} & ">";`, image = (x) => say(`colour'image(${x})`), number = (x) => say(`integer'image(${x})`);

const FORMS = {
  'a signal starts at its first value': [image('s'), 'green'],
  'a variable': [image('v'), 'green'],
  'a range that goes down': [image('d'), 'blue'],
  'a subtype of a subtype': [image('l'), 'blue'],
  'a range of the declaration\'s own': [image('i'), 'cyan'],
  'a declared initial value, as before': [image('e'), 'cyan'],
  'the whole enumeration, as before': [image('w'), 'red'],
  'an array\'s elements': [image('a(2)'), 'green'],
  'a record\'s field': [image('r.c'), 'green'],
  'a character': [say('character\'image(c)'), "'a'"],
  'a boolean': [say('boolean\'image(y)'), 'true'],
  '\'left, \'right, \'low, \'high': [image("late'left") + image("late'right") + image("late'low") + image("late'high"), 'green blue green blue'],
  'those of a range that goes down': [image("down'left") + image("down'right") + image("down'low") + image("down'high"), 'blue green green blue'],
  '\'ascending': [say("boolean'image(late'ascending)") + say("boolean'image(down'ascending)"), 'true false'],
  '\'rightof, \'pos and \'succ': [image("down'rightof(blue)") + number("late'pos(green)") + image("late'succ(green)"), 'cyan 1 cyan'],
  'a loop over it': [`for k in late loop ${image('k')} end loop;`, 'green cyan blue'],
  'a loop over it, down': [`for k in down loop ${image('k')} end loop;`, 'blue cyan green'],
  'an array indexed by it': [number("t'length") + number('t(green)') + number('t(blue)'), '3 7 9']
};
for (const [name, [body, expected]] of Object.entries(FORMS)) test(`#10472 a subtype of an enumeration: ${name}`, () => assert.equal(run(body), expected));

test('#10472 the netlist starts at the subtype\'s first value too, a signal\'s and an array\'s, no warnings', async () => {
  const d = elaborate(compile([{ path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is port (clk, w : in std_logic; k : in std_logic_vector(1 downto 0); a : out std_logic_vector(3 downto 0)); end;
architecture rtl of c is
  type colour is (red, green, cyan, blue);
  subtype late is colour range green to blue;
  type lates is array (0 to 3) of late;
  signal s : late;
  signal i : lates;
begin
  process (clk) begin
    if rising_edge(clk) then
      if w = '1' then s <= blue; i(to_integer(unsigned(k))) <= cyan; end if;
    end if;
  end process;
  a <= std_logic_vector(to_unsigned(colour'pos(s), 2)) & std_logic_vector(to_unsigned(colour'pos(i(to_integer(unsigned(k)))), 2));
end;
` }]), 'c');
  assert.deepEqual([...d.diags, ...designChecks(d)].map((x) => x.message), []);
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, ...FAST_SYNTH });
  assert.deepEqual(r.warnings.filter((x) => !/^Warning: Replacing memory \\\S+ with list of registers\./.test(x)), []);
  const same = compareNetlist(d, r, { name: 'subtypes' });
  assert.equal(same.status, 'pass', same.report ?? same.reason);
});
