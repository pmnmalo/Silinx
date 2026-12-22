// The Clocking Wizard's Cyclone V PLL through the Silinx toolchain (#9219's phase b): a design with the wizard's altera_pll
// (100 MHz and 25 MHz from the DE10-Nano's 50 MHz, each output's counter on a LED) synthesized by synth_intel_alm, which
// keeps it (the PLL counted of the part's six), placed and routed by nextpnr-mistral (0.2.0: the FPLL its reference pin
// reaches, its counters on global clock lanes), its .rbf written; every line of utilization and no warning. On the DE0-CV
// (the 5CEBA4: its PLL settings not checked against Quartus's) nextpnr-mistral refuses it, the step's error with its hint.
// The examples have no PLL: one must build on every board of MISTRAL_TARGETS, and only the DE10-Nano's part takes one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MISTRAL_TARGETS, exampleProject, silinxFlow } from './examples-lib.mjs';
import { clockModule, clockPlanner } from '../core/clocking.js';
import { PLL_HINT } from '../packages/silinx-fpga/src/open-flow-mistral.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-pll-cyclone5-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const SPEC = { wizard: 'clock', version: 1, name: 'clkgen', lang: 'verilog', family: 'cyclone5', inMHz: 50, input: 'clk_in', ibufg: false, reset: '', locked: 'locked',
  outputs: [{ port: 'clk100', mhz: 100 }, { port: 'clk25', mhz: 25 }] };
await clockPlanner(SPEC);

// blinky's project on a board, its sources the wizard's module and a top with a counter on each output
function pllProject(board) {
  const { dir, project } = exampleProject('blinky-fpga', MISTRAL_TARGETS.find(t => t.board === board), tmp);
  fs.rmSync(path.join(dir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src/clkgen.v'), clockModule(SPEC).code);
  fs.writeFileSync(path.join(dir, 'src/top.v'), 'module top(input clk, output [7:0] led);\n  wire clk100, clk25, locked;\n'
    + '  clkgen u_clk (.clk_in(clk), .clk100(clk100), .clk25(clk25), .locked(locked));\n  reg [27:0] a = 0; reg [25:0] b = 0;\n'
    + '  always @(posedge clk100) a <= a + 1;\n  always @(posedge clk25) b <= b + 1;\n  assign led = {locked, a[27:25], b[25:22]};\nendmodule\n');
  project.files = [{ path: 'src/clkgen.v', lang: 'verilog', role: 'design' }, { path: 'src/top.v', lang: 'verilog', role: 'design' }];
  project.top = 'top';
  return { dir, project };
}
// the indented lines under a heading of the log
const section = (lines, head) => { const out = []; for (const l of lines.slice(lines.indexOf(head) + 1)) { if (!/^  /.test(l)) break; out.push(l); } return out; };

test('the DE10-Nano: the PLL kept by the synthesis, placed on an FPLL by nextpnr-mistral, its .rbf written; no warnings', { timeout: 300000 }, async () => {
  const { dir, project } = pllProject('de10-nano');
  const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'trce', 'bitgen']);
  assert.equal(job.status, 'ok', job.lines.slice(-20).join('\n'));
  assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
  assert.deepEqual(section(job.lines, 'Device utilization (open synthesis):'), ['  Number of ALUTs: 56 out of 83820 0%', '  Number of flip-flops: 54 out of 167640 0%',
    '  Number of carry cells: 54', '  Number of global clock buffers: 2', '  Number of PLLs: 1 out of 6 17%', '  Number of IOs: 9 out of 145 6%']);
  assert.deepEqual(section(job.lines, 'Device utilization (nextpnr-mistral):').filter(l => /altera_pll|CLKENA/.test(l)), ['  MISTRAL_CLKENA: 2 out of 2 100%', '  altera_pll: 1 out of 6 17%']);
  assert.ok(job.lines.includes('Bitstream: build/top.rbf (7007204 bytes, nextpnr-mistral\'s)'));
});

test('the DE0-CV: nextpnr-mistral refuses the PLL (its part not measured against Quartus), the step\'s error with its hint', { timeout: 300000 }, async () => {
  const { dir, project } = pllProject('de0-cv');
  const job = await silinxFlow(dir, project, ['synth', 'translate', 'par']);
  assert.equal(job.status, 'error');
  const refusal = 'PLL \'u_clk_u_pll\': PLLs are supported on the 5CSEBA6U23I7 only (the device whose PLL settings were measured against Quartus), not on 5CEBA4F23C7.';
  assert.deepEqual(job.lines.slice(job.lines.findIndex(l => /^ERROR:Silinx - nextpnr-mistral failed/.test(l))).slice(0, 4), [
    `ERROR:Silinx - nextpnr-mistral failed: nextpnr stopped on an error: ${refusal}`, `  ERROR: ${refusal}`, PLL_HINT, '=== SILINX FAILED par (exit 1) ===']);
  assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
});
