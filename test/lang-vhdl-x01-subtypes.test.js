// std_logic_1164's subtypes of std_ulogic, X01, X01Z, UX01 and UX01Z (#12090), and the attributes of the bounds of every subtype of std_logic, std_ulogic
// or bit. The values are GHDL 6.1.0's (--std=93 and --std=08), a 'U' read as Silinx's 'X'.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { runCells } from './diff-synth.js';

const USE = 'library ieee; use ieee.std_logic_1164.all;';
// what a process reports after its statements, in both standards, with no message besides
const says = (decls, stmts, x, want) => {
  for (const std of ['93', '2008']) {
    const text = `${USE}\nentity tb is end;\narchitecture t of tb is\nsignal l : std_logic := 'H'; ${decls}\nbegin\nprocess begin ${stmts} wait for 1 ns; report "" & ${x}; wait; end process;\nend;`;
    const src = [{ path: 't.vhd', lang: 'vhdl', text, std, vhdl2008: std === '2008' }], run = simulate(src, 'tb', { until: 1e7 });
    assert.deepEqual([...(run.errors ?? []), ...run.design.diags, ...hdlCheck({ path: 't.vhd', sources: src, lint: false }).diags].map(d => d.message), [], x);
    assert.deepEqual(run.sim.log.map(e => e.text.trim()), [want], `${decls} ${x}`);
  }
};
const image = x => `std_logic'image(${x})(2)`, ends = t => ['left', 'right', 'low', 'high'].map(a => image(`${t}'${a}`)).join(' & ');

test('#12090 X01, X01Z, UX01 and UX01Z are types: of a signal, a field, an element, a parameter and a result', () => {
  says('signal z : X01;', 'z <= to_X01(l);', image('z'), '1');
  says('signal z : ieee.std_logic_1164.x01;', 'z <= to_X01(l);', image('z'), '1');
  for (const t of ['X01Z', 'UX01Z']) says(`signal z : ${t};`, "z <= 'Z';", image('z'), 'Z');
  says("type r is record a : X01; end record; type m is array (0 to 1) of UX01; signal q : r; signal n : m;", "q.a <= '0'; n <= ('0', '1');", `${image('q.a')} & ${image('n(1)')}`, '01');
  says('function f(x : X01) return UX01 is begin return not x; end; signal z : X01Z;', "z <= '1';", image('f(z)'), '0');
  says('function f(x : X01) return integer is begin return 1; end; function f(x : bit) return integer is begin return 2; end; signal z : X01Z;', '', "integer'image(f(z))", '1');
  says('function n return integer is variable c : integer := 0; begin for i in X01 loop c := c + 1; end loop; for i in UX01Z loop c := c + 10; end loop; return c; end;', '', "integer'image(n)", '53');
});

test('#12090 a type or an object of the design with one of the names is the design\'s', () => {
  says('type x01 is (a, b); signal z : x01 := b;', '', "x01'image(z)", 'b');
  says('constant x01 : integer := 5;', '', "integer'image(x01)", '5');
});

test("#12090 the bounds of a subtype of std_logic, std_ulogic or bit by its attributes, and a subtype of one", () => {
  for (const [t, want] of [['X01', 'X1X1'], ['X01Z', 'XZXZ']]) says('', '', ends(t), want);
  for (const [sub, want] of [["std_logic range 'Z' to '-'", 'Z-Z-'], ["std_ulogic range '1' downto '0'", '1001'], ["std_logic range 'L' to 'H'", 'LHLH'], ["X01 range '0' to '1'", '0101']]) says(`subtype s is ${sub};`, '', ends('s'), want);
  says("subtype s is std_logic range '0' to '1'; subtype s1 is s range '1' to '1'; signal z : s := '0'; signal o : s1 := '1';", 'z <= o;', `${ends('s1')} & ${image('z')}`, '11111');
  says("subtype s is bit range '1' to '1';", '', "bit'image(s'left)(2) & bit'image(s'low)(2)", '11');
});

test('#12090 the circuit of a signal of X01, with no message', async () => {
  const text = `${USE}
entity t is port (clk : in std_logic; a, b : in X01; y : out std_logic); end;
architecture r of t is
  signal z : X01; signal q : UX01Z;
begin
  z <= to_X01(a) xor b;
  process (clk) begin if rising_edge(clk) then q <= z; end if; end process;
  y <= q;
end;`, src = [{ path: 't.vhd', lang: 'vhdl', text }];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: src, lint: true }).diags.map(d => d.message), []);
  const lines = [], syn = await synthesizeOpen(elaborate(compile(src), 't'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const stim = [[0n, 0n], [0n, 1n], [1n, 0n], [1n, 1n], [1n, 1n]].map(([a, b]) => ({ a, b }));
  assert.deepEqual(runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: ['clk'], sim: {}, stim, outs: ['y'] }).slice(1).map(o => o.y.v), [0n, 1n, 1n, 0n]);
});
