// The Spartan-6's block RAMs and DSP48A1 in the routed design's simulation (#7512, packages/silinx-fpga/test/
// fpga-sim-s6-hard.js): a block RAM and a multiply-accumulate synthesized, packed and written as XDL agree with their
// netlists; the XDL with a block RAM's address pins swapped, its width or contents changed, a DSP48A1's input bits swapped,
// a pipeline register taken out or its OPMODE's bits swapped, each caught (the two simulators share the block's model:
// what they compare is the implementation's settings, pins and nets).
import test from 'node:test';
import assert from 'node:assert/strict';
import { s6Verilog, s6Phys } from './s6-lib.mjs';
import { placedXdlS6 } from '../packages/silinx-fpga/src/fpga/s6/xdl.js';
import { parseXdl, writeXdl } from '../packages/silinx-fpga/src/xdl.js';
import { compareS6 } from '../packages/silinx-fpga/test/fpga-sim-s6.js';

const build = async text => {
  const nl = await s6Verilog(text), d = s6Phys(nl);
  return { nl, text: writeXdl(placedXdlS6(nl, d.packed, d.phys, { site: [], tile: [], pos: [] }, { part: 'xc6slx16csg324-3', name: 'm' })) };
};
// the design's XDL changed on its site of a type; what the comparison says
function compared(x, type, change = () => {}) {
  const d = parseXdl(x.text), site = d.insts.find(i => i.type === type);
  change(d, site);
  const r = compareS6(x.nl, d, { cycles: 300, starts: 0 });
  return r && r.what;
}
const swap = (a, b) => (d, site) => { for (const n of d.nets) for (const q of n.inpins) if (q.inst === site.name) q.pin = q.pin === a ? b : q.pin === b ? a : q.pin; };
const set = (attr, f) => (d, site) => { const c = site.cfg.find(x => x.attr === attr); c.value = f(c.value); };

test('#7512 a block RAM (a RAMB16BWER, its contents set, a write port and a read port) agrees; its read address bits, width or contents changed caught', async () => {
  const x = await build(`module m(input clk, input we, input [9:0] wa, input [9:0] ra, input [15:0] d, output reg [15:0] q);
  reg [15:0] mem [0:1023]; integer i; initial for (i = 0; i < 1024; i = i + 1) mem[i] = i * 7;
  always @(posedge clk) begin if (we) mem[wa] <= d; q <= mem[ra]; end endmodule`);
  assert.equal(compared(x, 'RAMB16BWER'), null);
  // (ADDRB4 and ADDRB5: the read address's two lowest bits at width 18)
  assert.equal(compared(x, 'RAMB16BWER', swap('ADDRB4', 'ADDRB5')), 'outputs');
  assert.equal(compared(x, 'RAMB16BWER', set('DATA_WIDTH_B', v => (v === '18' ? '9' : '18'))), 'outputs');
  assert.equal(compared(x, 'RAMB16BWER', set('INIT_00', v => v.replace(/^./, c => (c === 'F' ? 'E' : 'F')))), 'outputs');
});

test('#7512 a multiply-accumulate (a DSP48A1: P <= A * B + C) agrees; its A bits, a pipeline register or its OPMODE bits changed caught', async () => {
  const x = await build(`module m(input clk, input signed [17:0] a, input signed [17:0] b, input signed [47:0] c, output reg signed [47:0] p);
  always @(posedge clk) p <= a * b + c; endmodule`);
  assert.equal(compared(x, 'DSP48A1'), null);
  assert.equal(compared(x, 'DSP48A1', swap('A0', 'A1')), 'outputs');
  assert.equal(compared(x, 'DSP48A1', set('A1REG', v => (v === '1' ? '0' : '1'))), 'outputs');
  // (OPMODE0 and OPMODE1: the X multiplexer's select, 1 and 0 here)
  assert.equal(compared(x, 'DSP48A1', swap('OPMODE0', 'OPMODE1')), 'outputs');
});
