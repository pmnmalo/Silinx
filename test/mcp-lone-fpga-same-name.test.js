// One FPGA on a bench whose folder and whose bench's own src/ each have a module of one name (#10562), through the MCP
// server, in Verilog and in VHDL, the bench's written first or last: the build, Simulate, Try it, Check Syntax and I/O Pin
// Planning all take the device's. Before, the module read last went to the board, with no warning. No warnings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

const tmp = await scratchEnv('silinx-lone-same-name-');
fs.mkdirSync(path.join(tmp, 'exchange'));
process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const ok = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(!!r.isError, false, `${name}: ${r.content[0].text}`);
  return { text: r.content[0].text, data: r.structuredContent };
};

// `counter`: `n` flip-flops, its output `q` always the level `on`, its last flip-flop on `last`
const HDL = {
  v: (n, on, clk = 'clk') => `module counter(input ${clk}, output q, output last);\n  reg [${n - 1}:0] n = 0;\n  always @(posedge ${clk}) n <= n + 1'b1;\n  assign q = 1'b${on};\n  assign last = n[${n - 1}];\nendmodule\n`,
  vhd: (n, on, clk = 'clk') => `library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\nentity counter is port (${clk} : in std_logic; q, last : out std_logic); end counter;
architecture rtl of counter is\n  signal n : unsigned(${n - 1} downto 0) := (others => '0');\nbegin
  process (${clk}) begin if rising_edge(${clk}) then n <= n + 1; end if; end process;\n  q <= '${on}';\n  last <= n(${n - 1});\nend rtl;\n`,
};
const UCF = 'NET "clk" LOC = "B8";\nNET "q" LOC = "M5";\nNET "last" LOC = "M11";\n';

// the last level of `q` in a run's waves
function level(file) {
  const vcd = fs.readFileSync(path.join(tmp, 'exchange', file), 'utf8'), at = /^\$var wire 1 (\S+) q\b/m.exec(vcd)[1];
  return Number(vcd.split('\n').filter((l) => /^[01]/.test(l) && l.slice(1) === at).at(-1)[0]);
}

for (const lang of ['v', 'vhd']) for (const order of ['first', 'last']) {
  test(`#10562 one FPGA, a module of one name in its folder and in the bench's src/, the bench's written ${order}, ${lang === 'v' ? 'Verilog' : 'VHDL'}: the device's everywhere`, async () => {
    const name = `lone_${lang}_${order}`, own = `basys2/src/counter.${lang}`, its = `src/counter.${lang}`;
    await ok('new_project', { name, board: 'basys2', language: lang === 'v' ? 'verilog' : 'vhdl' });
    // (the device's: 5 flip-flops, q 0; the bench's: 3, q 1, its clock of another name)
    const files = [[own, HDL[lang](5, 0)], [its, HDL[lang](3, 1, 'mclk')]];
    for (const [p, text] of order === 'last' ? files : files.reverse()) await ok('write_file', { project: name, path: p, text });
    await ok('write_file', { project: name, path: 'basys2/constraints/counter.ucf', text: UCF });
    await ok('set_top', { project: name, top: 'counter' });
    const pj = await P.readProject(name);
    assert.deepEqual(pj.files.filter((f) => /counter\.(v|vhd)$/.test(f.path)).map((f) => f.path), files.map(([p]) => p));
    const c = await ok('check_syntax', { project: name, top: 'counter' });
    assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
    const s = await ok('simulate', { project: name, top: 'counter', time_ns: 100, vcd: `${name}.vcd` });
    assert.deepEqual([level(`${name}.vcd`), s.data.warnings], [0, []]);
    const plan = await ok('pin_planning', { project: name });
    assert.deepEqual([plan.data.nets, plan.data.unassigned], [3, []]);
    const r = await ok('run_process', { project: name, process: 'synthesize' });
    assert.doesNotMatch(r.text, /^(WARNING|ERROR)/m);
    assert.equal(Number(/Number of Slice Flip Flops:\s+(\d+)/.exec(r.text)?.[1]), 5);
  });
}

test('#10562 a module only the bench has is still the one used', async () => {
  await ok('new_project', { name: 'lone_other', board: 'basys2', language: 'verilog' });
  const files = { 'basys2/src/top.v': 'module top(input clk, output q, output last);\n  counter u (.clk(clk), .q(q), .last(last));\nendmodule\n', 'src/counter.v': HDL.v(3, 1), 'basys2/constraints/top.ucf': UCF };
  for (const [p, text] of Object.entries(files)) await ok('write_file', { project: 'lone_other', path: p, text });
  await ok('set_top', { project: 'lone_other', top: 'top' });
  const r = await ok('run_process', { project: 'lone_other', process: 'synthesize' });
  assert.equal(Number(/Number of Slice Flip Flops:\s+(\d+)/.exec(r.text)?.[1]), 3);
});

for (const lang of ['v', 'vhd']) for (const order of ['first', 'last']) {
  test(`#10562 one FPGA, a test bench of the bench's own and one of the device's, each of its own module of the name, the bench's written ${order}, ${lang === 'v' ? 'Verilog' : 'VHDL'}`, async () => {
    const name = `tbs_${lang}_${order}`, V = lang === 'v';
    await ok('new_project', { name, board: 'basys2', language: V ? 'verilog' : 'vhdl' });
    const tb = (n) => (V ? `module ${n};\n  reg clk = 0;\n  wire q, last;\n  always #5 clk = ~clk;\n  counter u (.clk(clk), .q(q), .last(last));\nendmodule\n`
      : `library ieee;\nuse ieee.std_logic_1164.all;\nentity ${n} is end ${n};\narchitecture sim of ${n} is\n  signal clk : std_logic := '0';\n  signal q, last : std_logic;\nbegin\n  clk <= not clk after 5 ns;\n  u: entity work.counter port map (clk => clk, q => q, last => last);\nend sim;\n`);
    const files = [[`basys2/src/counter.${lang}`, HDL[lang](5, 0)], [`src/counter.${lang}`, HDL[lang](3, 1)]];
    for (const [p, text] of [...(order === 'last' ? files : files.reverse()), [`basys2/sim/tb_device.${lang}`, tb('tb_device')], [`sim/tb_bench.${lang}`, tb('tb_bench')]]) await ok('write_file', { project: name, path: p, text });
    await ok('set_top', { project: name, top: 'counter' });
    for (const [top, q] of [['tb_device', 0], ['tb_bench', 1]]) {
      const s = await ok('simulate', { project: name, top, time_ns: 100, vcd: `${name}_${top}.vcd` });
      assert.deepEqual([top, level(`${name}_${top}.vcd`), s.data.warnings], [top, q, []]);
    }
  });
}
