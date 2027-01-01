// A slice of a VHDL string as a target, g(2 to 4) := "xyz" (#12087), which stopped the simulation. The values are GHDL 6.1.0's (--std=93).
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { hdlText } from '../web/js/i18n-hdl.js';

const G = 'variable g : string(1 to 5) := "hello";', R = 'type r is record n : string(1 to 4); i : integer; end record;';
const run = (s, v = '', d = '') => {
  const sources = [{ path: 't.vhd', lang: 'vhdl', text: `entity tb is end;\narchitecture a of tb is\n${d}\nbegin\nprocess\n${v}\nbegin\n${s}\nwait; end process;\nend;` }];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources, lint: false }).diags.map(x => x.message), []);
  const r = simulate(sources, 'tb', { until: 1e7 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(x => x.message), []);
  return r.sim.log;
};
const said = (...a) => { const log = run(...a); assert.deepEqual(log.filter(l => l.kind !== 'note').map(l => l.text), []); return log.map(l => l.text.trim()); };
const fails = (...a) => run(...a).map(l => l.text.trim())[0].replace(/ \(in .*/, '');

test('#12087 a variable: constant and run-time bounds, a null slice, an aggregate with others, its length', () => {
  assert.deepEqual(said(`g(2 to 4) := "xyz"; report g; g(3 to 2) := ""; report g; g(i to i + 1) := g(4 to 5); report g; g(1 to 2) := 'a' & 'b'; report g;
    g(1 to 3) := (others => '.'); report g; report integer'image(g(2 to 4)'length);`, `${G} variable i : integer := 2;`),
  ['hxyzo', 'hxyzo', 'hzozo', 'abozo', '...zo', '3']);
});

test("#12087 a signal, two parts of it at once; a procedure's out parameter", () => {
  assert.deepEqual(said(`s(2 to 3) <= "XY"; s(4) <= 'Z'; wait for 1 ns; report s; s(3 to 5) <= "abc"; wait for 1 ns; report s;`, '', 'signal s : string(1 to 5) := "hello";'), ['hXYZo', 'hXabc']);
  assert.deepEqual(said('p(g(2 to 3)); report g;', `${G} procedure p(x : out string) is begin x := "QQ"; end;`), ['hQQlo']);
});

test("#12087 a record's string and an array's, a character of it too, variable and signal", () => {
  assert.deepEqual(said(`x.n(2) := 'Z'; x.n(3 to 4) := "YY"; report x.n; y.n(2 to 3) <= "ZZ"; wait for 1 ns; report y.n; y.n(1) <= 'Q'; wait for 1 ns; report y.n;`,
    'variable x : r := ("abcd", 1);', `${R} signal y : r := ("abcd", 1);`), ['aZYY', 'aZZd', 'QZZd']);
  assert.deepEqual(said(`x(2)(1) := 'Z'; x(1)(2 to 3) := "YY"; report x(1) & x(2);`, 'type l is array (1 to 2) of string(1 to 3); variable x : l := ("abc", "def");'), ['aYYZef']);
});

test('#12087 through an alias of a slice: its characters, its slices, all of it', () => {
  assert.deepEqual(said(`b(1) := 'L'; report g; b(2 to 3) := "MN"; report g; b := "xyz"; report g;`, `${G} alias b : string(1 to 3) is g(3 to 5);`), ['heLlo', 'heLMN', 'hexyz']);
});

test('#12087 another length and a slice out of the string stop the simulation, and say why, in Portuguese too', () => {
  const v = `${G} variable i : integer := 6; alias b : string(1 to 3) is g(2 to 4);`;
  const other = fails('g(2 to 4) := "xy";', v);
  assert.equal(other, 'a string of length 2 given to a slice of 3');
  assert.equal(hdlText(other), 'uma string de comprimento 2 dada a uma fatia de 3');
  assert.equal(fails('g(2 to i) := "xyzwq";', v), 'slice 2 to 6 out of range for a string of length 5');
  assert.equal(fails('b(2 to i - 2) := "xyz";', v), 'slice 2 to 4 out of range for a string of length 3');
  assert.equal(fails('b(i - 6 to 1) := "xy";', v), 'slice 0 to 1 out of range for a string of length 3');
  assert.equal(fails("b(i - 2) := 'x';", v), 'index 4 out of range for a string of length 3');
});

test('#12087 a slice against the direction of the string stops the simulation, as a vector does; null, nothing is written', () => {
  const v = `${G} variable i : integer := 4; alias b : string(1 to 3) is g(2 to 4); variable w : bit_vector(1 to 5);`;
  for (const s of ['g(4 downto 2) := "abc";', 'g(i downto 2) := "abc";']) assert.equal(fails(s, v), "slice 4 downto 2 of 'g' against its direction (1 to 5)");
  assert.equal(fails('w(i downto 2) := "111";', v), "slice 4 downto 2 of 'w' against its direction (1 to 5)");
  assert.equal(fails('b(i - 1 downto 1) := "abc";', v), "slice 3 downto 1 of 'the value' against its direction (1 to 3)");
  assert.deepEqual(said('g(2 downto i) := ""; report g; g(3 downto 3) := "L"; report g;', v), ['hello', 'heLlo']);
});
