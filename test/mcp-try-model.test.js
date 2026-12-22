// The MCP server's try_it of the files with their own editors' Try it (#9243, server/mcp-try-model.js): a truth table and a
// Boolean algebra (their rows, their don't cares), a Petri net (what fires, its marking, a deadlock), an HDL module in VHDL
// and in Verilog (its RTL schematic's values, its clock, the module chosen); no warnings; each one's refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-try-model-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const put = (project, path, x) => ok('write_file', { project, path, text: typeof x === 'string' ? x : JSON.stringify(x) });
const refused = async (args, text) => { const r = await call('try_it', args); assert.deepEqual([r.isError, r.text], [true, `try_it: ${text}`]); };

const S = 'xc3s250e/src';
const TABLE = { name: 'maj', lang: 'vhdl', inputs: ['a', 'b'], outputs: ['f', 'g'], table: { f: '011X', g: '0001' } };

test('#9243 try_it: a truth table and a Boolean algebra, their rows, outputs and don\'t cares; the refusals', async () => {
  await ok('new_project', { name: 't' });
  for (const ext of ['tt', 'bool']) {
    const file = `${S}/maj.${ext}.json`;
    await put('t', file, TABLE);
    const r = await ok('try_it', { project: 't', file, cycles: [{}, { b: 1 }, { a: 1, b: '1' }] });
    assert.deepEqual(r.text.split('\n'), [`maj.${ext}.json: 3 step(s), combinational (no clock):`,
      'step 0: inputs a=0 b=0; row 0; outputs f=0 g=0', 'step 1: inputs a=0 b=1; row 1; outputs f=1 g=0',
      'step 2: inputs a=1 b=1; row 3; outputs f=1 g=1; don\'t cares f']);
    assert.deepEqual([r.data.kind, r.data.cycles[2]], ['table', { cycle: 2, inputs: { a: 1, b: 1 }, row: 3, outputs: { f: 1, g: 1 }, dontCares: ['f'] }]);
  }
  const f = { project: 't', file: `${S}/maj.bool.json` };
  await refused(f, 'cycles: a drawing\'s inputs, one object per clock cycle (a circuit\'s per step)');
  await refused({ ...f, cycles: [{ c: 1 }] }, 'cycle 0: \'c\' is not an input (the inputs: a, b)');
  await refused({ ...f, cycles: [{ a: 2 }] }, 'cycle 0: a = 2 does not fit in 1 bit(s)');
  await refused({ ...f, cycles: [{}], ngspice: true }, 'ngspice: a circuit\'s');
  await refused({ ...f, cycles: [{}], module: 'x' }, 'module: not a drawing\'s');
  await refused({ project: 't', file: `${S}/no.tt.json`, cycles: [{}] }, `no drawing '${S}/no.tt.json' in the project 't'`);
  await put('t', `${S}/bad.bool.json`, { ...TABLE, name: 'bad', outputs: ['a', 'g'], table: { a: TABLE.table.f, g: TABLE.table.g } });
  const bad = await call('try_it', { project: 't', file: `${S}/bad.bool.json`, cycles: [{}] });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /^try_it: The table cannot be tried: correct its errors first\nERROR: /);
});

test('#9243 try_it: a Petri net stepped from its initial marking, its guard, a deadlock; the refusals', async () => {
  await ok('new_project', { name: 'p' });
  const net = { name: 'pn', lang: 'vhdl', inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'busy', width: 1 }],
    places: [{ id: 'p1', name: 'idle', x: 0, y: 0, tokens: 1, capacity: 1, outputs: {} }, { id: 'p2', name: 'run', x: 200, y: 0, tokens: 0, capacity: 1, outputs: { busy: '1' } }],
    transitions: [{ id: 't1', name: 'start', x: 100, y: 0, guard: 'go', outputs: {} }], arcs: [{ id: 'a1', from: 'p1', to: 't1', weight: 1 }, { id: 'a2', from: 't1', to: 'p2', weight: 1 }] };
  const file = `${S}/pn.pn.json`;
  await put('p', file, net);
  const r = await ok('try_it', { project: 'p', file, cycles: [{ go: 0 }, { go: 1 }, {}] });
  assert.deepEqual(r.text.split('\n'), ['pn.pn.json from its initial marking (idle=1 run=0), 3 clock cycle(s):',
    'cycle 0: inputs go=0; nothing fires; marking idle=1 run=0; outputs busy=0',
    'cycle 1: inputs go=1; fired start; marking idle=0 run=1; outputs busy=1; deadlock: no transition can fire, whatever the inputs',
    'cycle 2: inputs go=0; nothing fires; marking idle=0 run=1; outputs busy=1; deadlock: no transition can fire, whatever the inputs']);
  assert.deepEqual([r.data.kind, r.data.cycles[1]], ['petri', { cycle: 1, inputs: { go: 1 }, fired: ['start'], marking: { idle: 0, run: 1 }, outputs: { busy: 1 }, deadlock: true }]);
  await refused({ project: 'p', file, cycles: [{ stop: 1 }] }, 'cycle 0: \'stop\' is not an input (the inputs: go)');
  net.places[0].tokens = 3;
  await put('p', file, net);
  await refused({ project: 'p', file, cycles: [{}] }, 'The Petri net cannot be tried: correct its errors first\nERROR: place idle: 3 initial tokens, more than its capacity 1');
});

const CNT = {
  vhdl: ['cnt.vhd', `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity cnt is
  port (clk, rst, en : in std_logic; q : out std_logic_vector(2 downto 0));
end cnt;
architecture rtl of cnt is
  signal r : unsigned(2 downto 0) := "000";
begin
  process (clk) begin
    if rising_edge(clk) then
      if rst = '1' then r <= "000"; elsif en = '1' then r <= r + 1; end if;
    end if;
  end process;
  q <= std_logic_vector(r);
end rtl;
`],
  verilog: ['cnt.v', 'module cnt(input clk, input rst, input en, output reg [2:0] q);\n  initial q = 0;\n  always @(posedge clk) if (rst) q <= 0; else if (en) q <= q + 1;\nendmodule\n'],
};
for (const [lang, [f, text]] of Object.entries(CNT)) {
  test(`#9243 try_it: a ${lang} module, its RTL schematic clocked; no warnings`, async () => {
    const project = `h_${lang}`, file = `${S}/${f}`;
    await ok('new_project', { name: project });
    await put(project, file, text);
    const r = await ok('try_it', { project, file, cycles: [{ rst: 1 }, { en: 1 }, { en: 1 }, {}] });
    assert.equal(r.text.split('\n')[0], 'cnt (its RTL schematic): 4 clock cycle(s) of clk:');
    assert.deepEqual([r.data.kind, r.data.module, r.data.warnings, r.data.cycles.map((c) => c.outputs.q)], ['hdl', 'cnt', [], ['000', '001', '010', '010']]);
    assert.deepEqual(r.data.cycles[1].inputs, { rst: 0, en: 1 });
  });
}

test('#9243 try_it: an HDL source\'s module chosen; a package, a test bench, errors, a wrong argument refused', async () => {
  await ok('new_project', { name: 'h' });
  const two = `${S}/two.v`;
  await put('h', two, 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n\nmodule top2(input a, output y);\n  wire n;\n  inv u1(.a(a), .y(n));\n  inv u2(.a(n), .y(y));\nendmodule\n');
  const at = async (m) => { const r = await ok('try_it', { project: 'h', file: two, cycles: [{ a: 1 }], ...m }); return [r.data.module, r.data.cycles[0].outputs.y, r.data.warnings]; };
  assert.deepEqual(await at({}), ['top2', '1', []]);
  assert.deepEqual(await at({ module: 'inv' }), ['inv', '0', []]);
  const f = { project: 'h', file: two };
  await refused(f, 'cycles: the module\'s inputs, one object per clock cycle');
  await refused({ ...f, cycles: [{}], module: 'nope' }, `module: no module 'nope' in ${two} (inv, top2)`);
  await refused({ ...f, cycles: [{ b: 1 }] }, 'cycle 0: \'b\' is not an input (the inputs: a)');
  await refused({ ...f, cycles: [{}], routine: 'x' }, 'routine: not an HDL module\'s');
  await refused({ project: 'h', file: `${S}/none.v`, cycles: [{}] }, `no file '${S}/none.v' in the project 'h'`);
  await put('h', `${S}/p.vhd`, 'package p is\n  constant N : integer := 3;\nend p;\n');
  await refused({ project: 'h', file: `${S}/p.vhd`, cycles: [{}] }, 'p.vhd has no module to try: a package, or a file with errors (Check Syntax says them)');
  await put('h', 'xc3s250e/sim/tb.v', 'module tb;\n  reg a;\n  initial a = 0;\nendmodule\n');
  await refused({ project: 'h', file: 'xc3s250e/sim/tb.v', cycles: [{}] }, 'tb is a test bench: it is run by Simulate');
  await put('h', `${S}/bad.v`, 'module bad(input a, output y);\n  assign y = nope;\nendmodule\n');
  const bad = await call('try_it', { project: 'h', file: `${S}/bad.v`, cycles: [{}] });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /^try_it: The RTL schematic of bad cannot be tried: correct its errors first\nERROR:HDLCompiler - "xc3s250e\/src\/bad\.v" Line 2: .*nope/);
});
