// The flat Verilog the synthesis is given (synth-verilog.js): a block that reads no signal is an always_comb, which runs once at
// the start (#11115). An always @* there waits for a change that never comes, and leaves its signals unknown in a simulator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { diffSynth } from './diff-synth.js';

const flat = async (lang, text, top) => {
  const lib = compile([{ path: lang === 'vhdl' ? 't.vhd' : 't.v', lang, text }]), d = elaborate(lib, top);
  assert.deepEqual([...lib.errors, ...d.diags].map(x => x.message), []);
  const r = await synthesisInput(d);
  assert.deepEqual(r.warnings, []);
  return r.text;
};
// the head of the block that writes each signal: { name: 'always_comb' | 'always @*' }
const heads = text => Object.fromEntries([...text.matchAll(/^ {2}(always_comb|always @\*) begin\n([\s\S]*?)\n {2}end$/gm)].flatMap(([, h, b]) => [...b.matchAll(/^\s*\\?([\w$.]+) *(?:\[.*?\] )?<?= /gm)].map(m => [m[1], h])));

const K = `library ieee; use ieee.std_logic_1164.all;
entity k is port (a : in std_logic; y : out std_logic; z : out std_logic); end k;
architecture r of k is signal c : std_logic_vector(1 downto 0); begin c <= "10"; y <= a and c(1); z <= not a; end r;`;
const K2 = `module sub(input [3:0] points, input [1:0] sel, output dp); assign dp = ~points[sel]; endmodule
module k2(input [1:0] sel, output dp); sub u(.points(4'b0100), .sel(sel), .dp(dp)); endmodule`;

test('#11115 the issue\'s cases: the constant\'s block an always_comb, the others as they were', async () => {
  assert.deepEqual(heads(await flat('vhdl', K, 'k')), { c: 'always_comb', y: 'always @*', z: 'always @*' });
  assert.deepEqual(heads(await flat('verilog', K2, 'k2')), { 'u.points': 'always_comb', dp: 'always @*' });
});

test('#11115 the flat text of k2 simulated gives its values, whatever the selection', async () => {
  const { simulate } = await import('../core/compile.js');
  const text = await flat('verilog', K2, 'k2');
  const tb = 'module tb; reg [1:0] s; wire d; integer i; k2 u(.sel(s), .dp(d)); initial for (i = 0; i < 4; i = i + 1) begin s = i; #1 $display("%b", d); end endmodule';
  const r = simulate([{ path: 'k2.sv', text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e6 });
  assert.deepEqual(r.errors.map(e => e.message), []);
  assert.deepEqual(r.sim.log.filter(l => l.kind === 'print').map(l => l.text), ['1', '1', '0', '1']);
});

test('#11115 its own signal read after it is written is no reason to wait; one that keeps a value stays an always @*, which Yosys takes', async () => {
  const of = b => flat('verilog', `module t(output reg y, output reg z); always @* ${b} endmodule`, 't');
  for (const [body, head] of [['begin y = 0; z = y | 1; end', 'always_comb'], ['begin z = 0; if (z) y = 1; else y = 0; end', 'always_comb'], ['begin if (y == 0) y = 1; z = 0; end', 'always @*']]) {
    const text = await of(body);
    assert.deepEqual(heads(text), { y: head, z: head }, body);
    const files = await yosysNode(['-q', '-p', 'read_verilog -sv t.sv; synth -top t; write_verilog -noattr o.v'], { 't.sv': text });
    assert.ok(files['o.v'], body);
  }
});

// a statement after a return, or a turn after a next, is under a flag that Yosys takes for a condition: it sees a latch of what is given
// there, though none is made, and refuses it in an always_comb (#11870); what every path gives is no latch, and none is said (#11774)
const LOOP = "for i in 0 to 1 loop if i = 0 then z(1) <= '1'; else z(0) <= '1'; end if; next; end loop;";
for (const [name, decl, body, said] of [
  ['a statement after a return', "procedure p is begin z <= \"00\"; w <= '0'; return; z <= \"11\"; end;", 'p;', []],
  ['a signal given only after a return', "procedure p is begin z <= \"01\"; return; w <= '1'; end;", 'p;', ['w']],
  ['the same, with a variable given', "variable v : std_logic; procedure p is begin v := '0'; return; w <= '1'; end;", "p; z <= v & '1';", ['w']],
  ['a loop left early', `procedure p is begin w <= '0'; ${LOOP} return; end;`, 'p;', []],
  ['a loop left early, a variable given', `variable v : std_logic; procedure p is begin v := '0'; ${LOOP} return; end;`, 'p; w <= v;', []],
]) {
  test(`#11870 a process that reads no signal is built: ${name}`, { timeout: 120000 }, async () => {
    const text = `library ieee; use ieee.std_logic_1164.all;
entity t is port (a : in std_logic; w : out std_logic; z : out std_logic_vector(1 downto 0)); end;
architecture x of t is begin process (all) ${decl} begin ${body} end process; end;`;
    const r = await diffSynth({ name: 't', sources: [{ path: 't.vhd', lang: 'vhdl', text }], top: 't', sim: { cycles: 50 }, seed: 1 });
    assert.deepEqual([r.status, r.reason ?? null, Object.keys(r.cells).filter(c => /^LD/.test(c))], ['pass', null, []]);
    assert.deepEqual(r.warnings.map(w => /Latch inferred for signal `\\t\.\\(.+?)' from/.exec(w)?.[1] ?? w), said);
  });
}
