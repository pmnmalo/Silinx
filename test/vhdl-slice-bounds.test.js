// VHDL's slices whose run-time bounds are outside their vector or array (#11432): an error that stops the simulation, said before the slice
// is made, as an index outside it is. GHDL 6.1.0 stops on each of them (bound check failure), and gives the values of the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { simulate } from '../core/compile.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText: pt } = await import('../web/js/i18n-hdl.js');

const USE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const design = (h, l, body) => `${USE}entity t is end entity;
architecture a of t is
  signal s : unsigned(7 downto 0) := x"A5";
  function part(v : unsigned; k : integer) return integer is begin return to_integer(v(k downto v'low)); end function;
begin
  process
    type ints is array (3 downto 0) of integer;
    variable g : unsigned(7 downto 0) := x"A5"; variable z : unsigned(0 to 7) := x"A5"; variable y : unsigned(3 downto 0) := x"0"; variable q : ints := (1, 2, 3, 4);
    variable h : integer := ${h}; variable l : integer := ${l};
  begin
    wait for 5 ns;
    ${body}
    wait;
  end process;
end architecture;
`;
const say = x => `report integer'image(${x});`;
/** What the design says, its line with an error; its elaboration says nothing. */
function said(h, l, body) {
  const r = simulate([{ path: 't.vhd', text: design(h, l, body) }], 't', { until: 1e6 });
  assert.deepEqual([...r.errors, ...r.lib.errors, ...r.design.diags].map(m => m.message), []);
  return r.sim.log.map(m => (m.kind === 'error' ? `${m.line}: ${m.text}` : m.text));
}
const stops = slice => [`13: ${slice} (in t/process_7)`, 'simulation finished ($error) at 5 ns'];

test('#11432 a slice read outside its vector: an error, its line and its bounds', () => {
  assert.deepEqual(said(9, 0, 'l := to_integer(g(h downto 0));'), stops('slice 9 downto 0 out of range 7 downto 0'));
  assert.deepEqual(said(3, -2, 'l := to_integer(g(h downto l));'), stops('slice 3 downto -2 out of range 7 downto 0'));
  assert.deepEqual(said(9, 8, 'l := to_integer(s(h downto l));'), stops('slice 9 downto 8 out of range 7 downto 0'));
  assert.deepEqual(said(1, 9, 'l := to_integer(z(h to l));'), stops('slice 1 to 9 out of range 0 to 7'));
  assert.deepEqual(said(9, 4, 'l := part(g(7 downto 4), h);'), stops('slice 9 downto 4 out of range 7 downto 4'));
  // (one of a loop's variable: the elaboration's error, #11614)
  const r = simulate([{ path: 't.vhd', text: design(0, 0, 'for i in 0 to 5 loop l := l + to_integer(g(i + 3 downto i)); end loop;') }], 't', { until: 1e6 });
  assert.deepEqual([r.errors.map((e) => `${e.line}: ${e.message}`), r.sim ?? null], [["13: slice out of range for 'g'"], null]);
});

test('#11432 written, a variable, a signal and an array; an array\'s read', () => {
  assert.deepEqual(said(4, 0, "y(h downto l) := (others => '1');"), stops('slice 4 downto 0 out of range 3 downto 0'));
  assert.deepEqual(said(9, 6, 's(h downto l) <= "1111";'), stops('slice 9 downto 6 out of range 7 downto 0'));
  assert.deepEqual(said(4, 3, 'q(h downto l) := (8, 9);'), stops('slice 4 downto 3 out of range 3 downto 0'));
  assert.deepEqual(said(4, 3, 'q(1 downto 0) := q(h downto l);'), stops('slice 4 downto 3 out of range 3 downto 0'));
});

test('#11432 a slice in its range, a null one whatever its bounds, and one that is not reached: GHDL\'s values, nothing said', () => {
  const rows = [[7, 0, say('to_integer(g(h downto l))'), 165], [6, 4, say('part(g(7 downto 4), h)'), 2], [1, 3, say('to_integer(z(h to l))'), 2], [1, 0, `q(h downto l) := (8, 9); ${say('q(1) * 10 + q(0)')}`, 89],
    [3, 0, `y(h downto l) := g(h + 4 downto l + 4); ${say('to_integer(y)')}`, 10], [0, 0, `for i in 0 to 4 loop l := l + to_integer(g(i + 3 downto i)); end loop; ${say('l')}`, 30],
    [-5, 0, `g(h downto l) := g(h downto l); ${say('to_integer(g)')}`, 165], [2000000000, 0, `if h < 8 and g(h downto 0) = y then l := 1; end if; ${say('l')}`, 0]];
  for (const [h, l, body, value] of rows) assert.deepEqual(said(h, l, body), [String(value)], body);
});

test('#11432 a bound far outside: an answer at once, in the simulator and in the compiled one', () => {
  // (in a process of its own, stopped at its time limit: the simulator that makes such a slice does not come back)
  const far = [say('to_integer(g(h downto 0))'), say('to_integer(y & g(h downto 0))'), say('to_integer(g(h downto 0) + 1)'), "s(h downto 0) <= (others => '1');", "y(h downto 0) := (others => '1');"];
  const cycle = `${USE}entity t is port (g : in std_logic_vector(3 downto 0); h : in integer; y : out std_logic_vector(3 downto 0)); end entity;
architecture a of t is begin y <= std_logic_vector(resize(unsigned(g(h downto 0)), 4)); end architecture;`;
  const at = f => JSON.stringify(new URL(f, import.meta.url).href);
  const code = `import { simulate } from ${at('../core/compile.js')}; import { compiledOf } from ${at('compiled-diff.js')};
    for (const text of ${JSON.stringify(far.map(x => design(2000000000, 0, x)))}) console.log(simulate([{ path: 't.vhd', text }], 't', { until: 1e6 }).sim.log[0]?.text);
    const c = await compiledOf([{ path: 't.vhd', lang: 'vhdl', text: ${JSON.stringify(cycle)} }], 't');
    c.set('g', 5); c.set('h', 2000000000); c.reset(); c.cycle(1); c.set('h', 1); c.cycle(1); console.log('compiled', Number(c.get('y')));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 60000, killSignal: 'SIGKILL' });
  assert.equal(r.error?.code, undefined, 'no answer in 60 s');
  assert.equal(r.stderr, '');
  assert.deepEqual(r.stdout.trim().split(/\r?\n/), [...far.map(x => `slice 2000000000 downto 0 out of range ${x.startsWith('y(') ? '3' : '7'} downto 0 (in t/process_7)`), 'compiled 1']);
});

test('#11432 the message in Portuguese', () => {
  assert.equal(pt('slice 9 downto 0 out of range 7 downto 0'), 'fatia 9 downto 0 fora dos limites 7 downto 0');
  assert.equal(pt('slice 1 to 9 out of range 0 to 7 (in t/process_7)'), 'fatia 1 to 9 fora dos limites 0 to 7 (em t/process_7)');
});
