// The ECP5's EHXPLLL and the Gowin's rPLL in the compiled cycle simulator (#11068, core/compiled-prims-pll.js): their outputs, both
// edges, phases, duty cycles, their lock and their resets, as the event-driven simulator's of Silinx's models; what has no compiled
// model is said. (The other families' PLLs: compiled-sim.test.js.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf, same } from './compiled-diff.js';
import { compileDesign } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const TOP = (made) => [{ path: 'p.v', lang: 'verilog', text: `module p(input clk, input rst, output lock, output [7:0] q, output [7:0] f, output [7:0] m);
  wire c; ${made}
  reg [7:0] a = 0, b = 0, d = 0; always @(posedge c) a <= a + 1; always @(negedge c) b <= b + 3; always @(posedge clk) d <= d + a;
  assign q = a; assign f = b; assign m = d; endmodule` }];
const LL = (g, conns) => `wire fb; EHXPLLL #(${g}) u(.CLKI(clk), .LOCK(lock), ${conns});`;
const RP = (g, conns) => `rPLL #(${g}) u(.CLKIN(clk), .LOCK(lock), ${conns});`;

test('#11068 the EHXPLLL and the rPLL compiled: every output, its phase and its duty cycle, the lock and the resets, as the event-driven simulator\'s', { timeout: 600000 }, async () => {
  for (const [made, inputs] of [
    // (ratios with no common factor: else an edge of the two clocks at once, midway, which the event-driven model's picoseconds round apart)
    [LL('.CLKI_DIV(4), .CLKFB_DIV(3), .CLKOP_DIV(11), .CLKOS_ENABLE("ENABLED"), .CLKOS_DIV(17)', ".CLKFB(fb), .CLKOP(fb), .CLKOS(c), .RST(1'b0)")],
    [LL('.CLKI_DIV(3), .CLKFB_DIV(2), .FEEDBK_PATH("INT_OS"), .CLKOS_DIV(9), .CLKOS_CPHASE(4), .CLKOS2_ENABLE("ENABLED"), .CLKOS2_DIV(6), .CLKOS2_CPHASE(1), .CLKOS2_FPHASE(3)', ".CLKOS2(c), .RST(1'b0)")],
    [LL('.CLKFB_DIV(1), .CLKOP_DIV(8), .CLKOP_CPHASE(7), .CLKOS3_ENABLE("ENABLED"), .CLKOS3_DIV(16), .CLKOS3_CPHASE(15)', '.CLKFB(fb), .CLKOP(fb), .CLKOS3(c), .RST(rst)'), { p: 0.05 }],
    [RP('.FCLKIN("27"), .IDIV_SEL(4), .FBDIV_SEL(22), .ODIV_SEL(4), .DYN_SDIV_SEL(6)', ".CLKOUTD(c), .RESET(1'b0), .RESET_P(1'b0)")],
    [RP('.IDIV_SEL(2), .FBDIV_SEL(4)', ".CLKOUT(c), .RESET(1'b0), .RESET_P(1'b0)")],
    [RP('.IDIV_SEL(3), .FBDIV_SEL(2), .PSDA_SEL("0011"), .DUTYDA_SEL("0110")', ".CLKOUTP(c), .RESET(1'b0), .RESET_P(1'b0)")],
    [RP('.IDIV_SEL(1), .FBDIV_SEL(2), .PSDA_SEL("1000"), .CLKOUTD3_SRC("CLKOUTP")', '.CLKOUTD3(c), .RESET(rst), .RESET_P(1\'b0)'), { p: 0.05 }],
  ]) {
    const sim = await compileDesign(designOf(TOP(made), 'p'), { run: yosysNode });
    assert.deepEqual([sim.warnings, sim.model.stats.dcms], [[], 1], made);
    await same(TOP(made), 'p', { cycles: 300, p: 0, ...inputs });
  }
  for (const [made, why] of [[LL('.CLKFB_DIV(1)', '.CLKFB(fb), .CLKOP(fb), .CLKOS(c), .PHASESTEP(rst)'), /has its dynamic phase or its clock enables driven by the design/],
    [RP('.DYN_IDIV_SEL("true")', '.CLKOUT(c)'), /the PLL '.*' has a dynamic divider or phase: the compiled simulator has no model of it/]])
    await assert.rejects(compileDesign(designOf(TOP(made), 'p'), { run: yosysNode }), why);
});
