// The 7-series' flip-flops with no INIT written, through synthesis, place and route (#11740): a set or preset one starts at its
// library's 1 and the others at 0, instances and registers inferred from the HDL, on the Artix-7 and on a Zynq; a written 0 or 1
// kept. Checked in nextpnr's FASM (ZINI: a start at 0) and in the model of the routed design, simulated before any clock edge.
// A build had each at 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { primitiveSources } from '../core/unisim.js';
import { routedModel } from '../core/flow-models-nextpnr.js';
import { yosysNode, nextpnrXc7Node, loadBitDbXc7 } from '../packages/silinx-fpga/src/node.js';
import { xc7HighStarts } from '../packages/silinx-fpga/src/open-flow-xc7.js';

const ARTIX = { family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', part: 'xc7a35tcpg236-1', pins: 'W5 V17 V16 W16 U16 E19 U19 V19 W18 U15 U14 V14 V13 V3' };
const ZYNQ = { family: 'artix7', device: 'xc7z020', pkg: 'clg400', part: 'xc7z020clg400-1', pins: 'H16 M20 M19 D19 R14 P14 N16 M14 Y18 Y19 Y16 Y17 U18 U19' };   // (the Zynq-7000's fabric is the Artix-7's)
const PORTS = ['clk', 'p', 'd[0]', 'd[1]', ...Array.from({ length: 10 }, (_, i) => `o[${i}]`)];
// the instances of o[3] ... : [type, INIT written, other pins, the start]; o[2:0] are inferred
const FFS = [['FDPE', '', '.CE(1\'b1), .PRE(p)', 1], ['FDSE', '', '.CE(1\'b1), .S(p)', 1], ['FDPE', "1'b0", '.CE(1\'b1), .PRE(p)', 0], ['FDSE', "1'b1", '.CE(1\'b1), .S(p)', 1],
  ['FDCE', '', '.CE(1\'b1), .CLR(p)', 0], ['FDRE', "1'b1", '.CE(1\'b1), .R(p)', 1], ['FDSE', "1'b0", '.CE(1\'b1), .S(p)', 0]];
const START = [1, 1, 0, ...FFS.map(f => f[3])];
const DESIGN = `module top (input clk, input p, input [1:0] d, output [9:0] o);
  reg a, b, c;
  always @(posedge clk or posedge p) if (p) a <= 1; else a <= d[0];
  always @(posedge clk) if (p) b <= 1; else b <= d[1];
  always @(posedge clk or posedge p) if (p) c <= 0; else c <= d[0] ^ d[1];
  assign o[2:0] = {c, b, a};
${FFS.map(([type, init, sr], i) => `  ${type}${init && ` #(.INIT(${init}))`} u${i} (.Q(o[${i + 3}]), .C(clk), .D(d[${i & 1}] ^ o[${i}]), ${sr});`).join('\n')}
endmodule
`;
const BENCH = `module tb; reg clk = 0, p = 0; reg [1:0] d = 0; wire [9:0] o;
  gate dut (.clk(clk), .p(p), .d(d), .o(o));
  initial begin #150 $display("start %b", o); end
endmodule
`;

for (const { pins, ...chip } of [ARTIX, ZYNQ]) {
  test(`#11740 the ${chip.device}: a set or preset flip-flop with no INIT starts at 1, a clear or reset one at 0, a written start kept; no warning`, { timeout: 600000 }, async () => {
    const files = {}, log = [], nextpnr = nextpnrXc7Node();
    delete nextpnr.runApart;
    const xdc = pins.split(' ').map((l, i) => `set_property -dict { PACKAGE_PIN ${l} IOSTANDARD LVCMOS33 } [get_ports {${PORTS[i]}}]\n`).join('') + 'create_clock -period 10 -name clk [get_ports clk]\n';
    const r = await runOpenFlow({ top: 'top', speed: '-1', ...chip, steps: ['synth', 'translate', 'par'] }, { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: DESIGN }],
      ucf: xdc, ucfName: 'top.xdc', yosys: yosysNode, nextpnr: { xc7: nextpnr }, bitDb: () => loadBitDbXc7(chip.part), write: (n, t) => { files[n] = t; return n; }, read: n => files[n] ?? null, save: () => {} });
    assert.equal(r.ok, true, log.slice(-8).join('\n'));
    assert.deepEqual(log.filter(l => /WARNING|ERROR/.test(l)), []);
    assert.equal([...files['open/routed.fasm'].matchAll(/FF\.ZINI$/gm)].length, START.filter(v => !v).length, 'the starts at 0 of the FASM');
    const own = [{ path: 'gate.v', lang: 'verilog', text: await routedModel(files['open/routed.json'], { family: chip.family, run: yosysNode, name: 'gate' }) }, { path: 'tb.v', lang: 'verilog', text: BENCH }];
    const sim = new Simulator(elaborate(compile([...primitiveSources(own), ...own]), 'tb'));
    sim.run(2e5);
    assert.deepEqual(sim.log.map(e => e.text), [`start ${[...START].reverse().join('')}`]);
  });
}

test('#11740 xc7HighStarts: the 1 written on a set or preset cell alone; a netlist with none, its own text', () => {
  const text = cells => JSON.stringify({ modules: { t: { cells } } });
  const out = JSON.parse(xc7HighStarts(text({ a: { type: 'FDPE', parameters: { INIT: 'x' } }, b: { type: 'FDSE' }, c: { type: 'FDPE', parameters: { INIT: '0' } }, d: { type: 'FDCE', parameters: { INIT: 'x' } } }))).modules.t.cells;
  assert.deepEqual(Object.values(out).map(c => c.parameters?.INIT), ['1', '1', '0', 'x']);
  const none = text({ d: { type: 'FDCE', parameters: { INIT: 'x' } } });
  assert.equal(xc7HighStarts(none), none);
});
