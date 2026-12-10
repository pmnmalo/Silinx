// The Silinx toolchain takes SystemVerilog (#8034, phase 3): a project's .sv source (logic, an enum, always_ff and
// always_comb, unique case, inside, foreach) synthesized on a board of each family of its lists (the Spartan-3E's, the
// Spartan-6's, the iCE40's, the ECP5's, the Gowin's, the 7-series'), with no warnings but a Spartan's unplaced pins':
// its front end reads it and writes the flat SystemVerilog Yosys reads (core/synth-front.js), whatever the source's
// language.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runOpenImplementation } from '../server/open-flow.js';
import { resolveBoard } from '../core/devices.js';

const config = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-config-'));
process.env.SILINX_CONFIG_DIR = config;
test.after(() => fs.rmSync(config, { recursive: true, force: true }));

const SV = `module sv_top(input logic clk, input logic [3:0] sw, output logic [3:0] led);
  typedef enum logic [1:0] { IDLE, RUN, STOP } state_t;
  state_t state;
  logic [3:0] count;
  always_ff @(posedge clk) begin
    unique case (state)
      IDLE: if (sw[0]) state <= RUN;
      RUN: begin count <= count + 1'b1; if (sw[1]) state <= STOP; end
      default: state <= IDLE;
    endcase
  end
  always_comb begin
    foreach (led[i]) led[i] = count[i] ^ (sw inside {[4'd8:4'd15]});
  end
endmodule
`;

for (const board of ['basys2', 'nexys3', 'icestick', 'ulx3s', 'tangnano9k', 'basys3']) {
  test(`#8034 a .sv source synthesized by the Silinx toolchain: ${board}, no warnings`, { timeout: 300000 }, async () => {
    const device = resolveBoard(board, { fallback: null }).board.device;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-sv-'));
    try {
      fs.mkdirSync(path.join(dir, 'src'));
      fs.writeFileSync(path.join(dir, 'src/sv_top.sv'), SV);
      const lines = [];
      const job = { log: l => lines.push(l), result: null, cancelled: false, procs: new Set() };
      const project = { name: 'sv', top: 'sv_top', device, files: [{ path: 'src/sv_top.sv', lang: 'verilog', role: 'design' }] };
      const result = await runOpenImplementation(job, { project, projectDir: dir, steps: ['synth'] });
      assert.deepEqual(result.completedSteps, ['synth'], lines.join('\n'));
      // (a Spartan's with no constraints file: its pins chosen, ISE's warning; else none)
      const unplaced = 'WARNING: 9 port bit(s) have no LOC constraint (clk, sw<0>, sw<1>, sw<2>, sw<3>, led<0>, led<1>, led<2>, …): Silinx assigns free I/O pins automatically - do NOT program real hardware with this bitstream';
      assert.deepEqual(lines.join('\n').split('\n').filter(l => /WARNING|ERROR/.test(l)), /^spartan/.test(device.family) ? [unplaced] : []);
      // (its flip-flops kept: the state machine and the counter, 2 + 4)
      const ffs = result.reports.synthesis.utilization.find(u => /Flip Flops|registers|FF/i.test(u.name));
      assert.ok(ffs?.used >= 6, JSON.stringify(result.reports.synthesis.utilization));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
}
