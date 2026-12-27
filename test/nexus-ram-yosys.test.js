// The Lattice Nexus's memories (#9212: nexus-bram.js, nexus-prims.js's DPR16X4) as Yosys's synth_lattice maps them, on the
// CrossLink-NX and the Certus-NX: a memory of each width simulated from its source and from its netlist, the same outputs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { primitiveSources } from '../core/unisim.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { NEXUS_SOURCE } from '../packages/silinx-hdl/src/nexus-prims.js';
import { CROSSLINKNX, CERTUSNX } from '../packages/silinx-fpga/src/open-flow-nexus.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { run } from './nexus-prims-lib.mjs';

const memory = (name, { aw, w, style = 'block', dual = false, rst = false, be = 0 }) => `module ${name}(input clk, input we, input rst, input [${Math.max(be, 1) - 1}:0] be, input [${aw - 1}:0] wa, input [${aw - 1}:0] ra, input [${w - 1}:0] d, output reg [${w - 1}:0] q);
  (* ram_style = "${style}" *) reg [${w - 1}:0] m [0:${2 ** aw - 1}];
  integer i, b;
  initial begin q = 0; for (i = 0; i < ${2 ** aw}; i = i + 1) m[i] = (i * 40503 + 77) ^ (i >> 3); end
  always @(posedge clk) begin
    ${be ? `for (b = 0; b < ${be}; b = b + 1) if (we && be[b]) m[wa][b * ${w / be} +: ${w / be}] <= d[b * ${w / be} +: ${w / be}];` : 'if (we) m[wa] <= d;'}
    ${dual ? '' : `${rst ? 'if (rst) q <= 0; else ' : ''}q <= m[ra];`}
  end${dual ? `\n  always @* q = m[ra];` : ''}
endmodule`;
const memoryBench = (top, { aw, w, be = 0 }) => `\`timescale 1ns / 1ps
module tb;
  reg clk = 0, we = 0, rst = 0; reg [${Math.max(be, 1) - 1}:0] be = 0; reg [${aw - 1}:0] wa = 0, ra = 0; reg [${w - 1}:0] d = 0; wire [${w - 1}:0] q;
  integer seed = 7, n; reg [63:0] sum = 0;
  ${top} u (.clk(clk), .we(we), .rst(rst), .be(be), .wa(wa), .ra(ra), .d(d), .q(q));
  initial begin
    for (n = 0; n < 1500; n = n + 1) begin
      ra = n < 700 ? n * 23 : $random(seed); wa = ($random(seed) & 1) ? ra : $random(seed); d = {$random(seed), $random(seed)}; be = $random(seed);
      we = n >= 700 && ($random(seed) & 1); rst = ($random(seed) & 15) == 0;
      #5 clk = 1; #5 clk = 0;
      if (^q === 1'bx) $display("X at %0d", n);
      sum = {sum[62:0], sum[63] ^ sum[3]} ^ q;
      if (n % 100 == 99) $display("%0d %h", n, sum);
    end
    $finish;
  end
endmodule`;

// (a test per memory: the eight in one took up to 600 s on CI, #11236)
const kinds = [
  ['w1', { aw: 14, w: 1 }, /^PDPSC16K$/], ['w2', { aw: 13, w: 2 }, /^PDPSC16K$/], ['w4', { aw: 12, w: 4 }, /^PDPSC16K$/], ['w9', { aw: 11, w: 9 }, /^PDPSC16K$/],
  ['w18', { aw: 10, w: 18, rst: true }, /^PDPSC16K$/], ['w36', { aw: 9, w: 36, be: 4 }, /^PDPSC16K$/], ['dist', { aw: 5, w: 6, style: 'distributed', dual: true }, /^DPR16X4$/],
  ['huge', { aw: 14, w: 32, style: 'huge' }, /^DPSC512K$/],
];
for (const [name, o, cell] of kinds) {
  test(`the RAMs synth_lattice maps, ${name}: its netlist runs as its source, its initial values, on the CrossLink-NX and the Certus-NX`, { timeout: 900000 }, async () => {
    const design = [{ path: `${name}.v`, lang: 'verilog', text: memory(name, o) }], tb = { path: 'tb.v', lang: 'verilog', text: memoryBench(name, o) };
    const want = run([...design, tb], 'tb');
    assert.equal(want.length, 15, name);
    const nets = [];
    let seen;
    for (const b of [CROSSLINKNX, CERTUSNX]) {
      const fe = flowFrontEnd(design, name, {});
      assert.deepEqual(fe.errors, [], name);
      const r = await b.synth(fe.input(), { run: yosysNode });
      nets.push(r.files[`${r.top}_yosys.v`]);
      seen = Object.keys(r.cells).filter((c) => /16K|512K|DPR/.test(c));
    }
    assert.ok(seen.length === 1 && cell.test(seen[0]), `${name}: ${seen}`);
    for (const net of new Set(nets)) {
      const netlist = { path: `${name}_net.v`, lang: 'verilog', text: net };
      assert.deepEqual(primitiveSources([netlist]).map((s) => s.path), ['<silinx>/nexus.vhd'], name);
      assert.deepEqual(run([NEXUS_SOURCE, netlist, tb], 'tb'), want, name);
    }
  });
}
