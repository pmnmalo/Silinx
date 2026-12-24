// Flip-flops on the falling edge on the 7-series (#10362): the model after place and route stopped on "the routed design's FDRE_1
// … has its pin C inverted, which its model does not take". A design with each kind of flip-flop (synchronous reset and set,
// asynchronous clear and preset) on each edge, in VHDL and in Verilog, is placed and routed; its model is made and does what the
// sources do, simulated on the same test bench.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { routedModel } from '../core/flow-models-nextpnr.js';
import { simulate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { yosysNode, nextpnrXc7Node, loadBitDbXc7 } from '../packages/silinx-fpga/src/node.js';

const PART = 'xc7a35tcpg236-1';
const SPEC = { top: 'top', steps: ['synth', 'translate', 'par'], family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', speed: '-1', part: PART };
const PINS = { clk: 'W5', d: 'V17', ce: 'V16', r: 'W16', 'q[0]': 'U16', 'q[1]': 'E19', 'q[2]': 'U19', 'q[3]': 'V19', 'q[4]': 'W18', 'q[5]': 'U15', 'q[6]': 'U14', 'q[7]': 'V14' };
const XDC = `${Object.entries(PINS).map(([p, l]) => `set_property -dict { PACKAGE_PIN ${l} IOSTANDARD LVCMOS33 } [get_ports {${p}}]\n`).join('')}create_clock -period 10 -name clk [get_ports clk]\n`;

// q[0..3] on the falling edge, q[4..7] on the rising one: reset, set, clear, preset
const KINDS = [['', '0'], ['', '1'], ['async', '0'], ['async', '1']];
const VERILOG = `module top(input clk, input d, input ce, input r, output reg [7:0] q);
  initial q = 8'b10101010;
${['negedge', 'posedge'].flatMap((e, k) => KINDS.map(([a, v], i) => `  always @(${e} clk${a ? ' or posedge r' : ''}) if (r) q[${4 * k + i}] <= 1'b${v}; else if (ce) q[${4 * k + i}] <= d;\n`)).join('')}endmodule
`;
const VHDL = `library ieee;
use ieee.std_logic_1164.all;
entity top is
  port (clk, d, ce, r : in std_logic; q : out std_logic_vector(7 downto 0));
end top;
architecture rtl of top is
  signal s : std_logic_vector(7 downto 0) := "10101010";
begin
  q <= s;
${['falling_edge', 'rising_edge'].flatMap((e, k) => KINDS.map(([a, v], i) => {
    const n = 4 * k + i, edge = `${e}(clk)`;
    return a ? `  process (clk, r) begin
    if r = '1' then s(${n}) <= '${v}'; elsif ${edge} then if ce = '1' then s(${n}) <= d; end if; end if;
  end process;\n` : `  process (clk) begin
    if ${edge} then if r = '1' then s(${n}) <= '${v}'; elsif ce = '1' then s(${n}) <= d; end if; end if;
  end process;\n`;
  })).join('')}end rtl;
`;
// d, ce and r changed between the edges, by a fixed sequence that takes every combination of them before each edge; q after each change
const bench = (name) => `module tb; reg clk = 0, d = 0, ce = 0, r = 0; wire [7:0] q; reg [15:0] l = 16'hACE1; integer i;
  ${name} u (.clk(clk), .d(d), .ce(ce), .r(r), .q(q));
  initial begin #100 $display("start %b", q);
    for (i = 0; i < 200; i = i + 1) begin
      l = {l[14:0], l[15] ^ l[13] ^ l[12] ^ l[10]}; {d, ce} = l[1:0]; r = l[4] & l[7]; #5 $display("%0d %b%b%b %b", i, d, ce, r, q);
      clk = ~clk; #5 $display("%0d clk %b %b", i, clk, q);
    end
  end
endmodule
`;
function run(sources, name) {
  const r = simulate([...primitiveSources(sources), ...sources, { path: 'tb.v', lang: 'verilog', text: bench(name) }], 'tb', { until: 10000000 });
  assert.deepEqual([...r.lib.errors, ...r.design.diags].map((d) => d.message), []);
  assert.deepEqual(r.sim.log.filter((e) => e.kind === 'warning' || e.kind === 'error').map((e) => e.text), []);
  return r.sim.log.map((e) => e.text);
}

for (const src of [{ path: 'src/top.v', lang: 'verilog', text: VERILOG }, { path: 'src/top.vhd', lang: 'vhdl', text: VHDL }]) {
  test(`#10362 each kind of flip-flop on each edge, in ${src.lang}: placed and routed, no warning; its model does what the sources do`, { timeout: 180000 }, async () => {
    const files = {}, log = [];
    const r = await runOpenFlow(SPEC, { log: (l) => log.push(l), sources: () => [src], ucf: XDC, ucfName: 'top.xdc', yosys: yosysNode, nextpnr: { xc7: nextpnrXc7Node() }, bitDb: () => loadBitDbXc7(PART),
      write: (n, d) => { files[n] = d; return n; }, read: (n) => files[n] ?? null, save() {} });
    assert.ok(r.ok, r.error);
    assert.deepEqual(log.filter((l) => /WARNING|ERROR/.test(l)), []);
    const model = await routedModel(files['open/routed.json'], { family: 'artix7', run: yosysNode, name: 'gate' });
    assert.deepEqual([...model.matchAll(/^\s*(FD\w+)\b/gm)].map((m) => m[1]).sort(), ['FDCE', 'FDCE_1', 'FDPE', 'FDPE_1', 'FDRE', 'FDRE_1', 'FDSE', 'FDSE_1']);
    const want = run([src], 'top');
    assert.equal(want.length, 401);
    assert.deepEqual(run([{ path: 'gate.v', lang: 'verilog', text: model }], 'gate'), want);
  });
}
