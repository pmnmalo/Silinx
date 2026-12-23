// The Clocking Wizard's Cyclone V PLL through the Silinx toolchain (#9219's phase b): a design with the wizard's altera_pll
// (100 MHz and 25 MHz from the board's 50 MHz, each output's counter on a LED) synthesized by synth_intel_alm, which
// keeps it (the PLL counted of the part's six), placed and routed by nextpnr-mistral (0.2.0 on the
// DE10-Nano, 0.4.0 on the DE0-CV and the DE1-SoC: the FPLL its reference pin reaches, its counters on global clock lanes), its .rbf written; every line of utilization and no warning. On another
// part (a 5CEBA2: its PLL settings not checked against Quartus's) nextpnr-mistral refuses it, the step's error with its hint.
// The PLL's outputs' timing (phase d): each reported against the frequency the PLL makes, a path between the two among them.
// The examples have no PLL: one must build on every board of MISTRAL_TARGETS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MISTRAL_TARGETS, exampleProject, silinxFlow } from './examples-lib.mjs';
import { clockModule, clockPlanner } from '../core/clocking.js';
import { PLL_HINT, pllClocks } from '../packages/silinx-fpga/src/open-flow-mistral.js';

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
    + '  clkgen u_clk (.clk_in(clk), .clk100(clk100), .clk25(clk25), .locked(locked));\n  reg [27:0] a = 0; reg [25:0] b = 0; reg [2:0] c = 0;\n'
    + '  always @(posedge clk100) a <= a + 1;\n  always @(posedge clk25) begin b <= b + 1; c <= a[27:25]; end\n  assign led = {locked, c, b[25:22]};\nendmodule\n');
  project.files = [{ path: 'src/clkgen.v', lang: 'verilog', role: 'design' }, { path: 'src/top.v', lang: 'verilog', role: 'design' }];
  project.top = 'top';
  return { dir, project };
}
// the indented lines under a heading of the log
const section = (lines, head) => { const out = []; for (const l of lines.slice(lines.indexOf(head) + 1)) { if (!/^  /.test(l)) break; out.push(l); } return out; };

// (each board's part: its ALUTs, flip-flops, PLLs and pins, and its .rbf's size)
for (const [name, board, aluts, ffs, plls, ios, rbf] of [['DE10-Nano', 'de10-nano', '83820 0%', '167640 0%', '6 17%', '145 6%', 7007204],
  ['DE1-SoC', 'de1-soc', '64140 0%', '128280 0%', '6 17%', '288 3%', 7007204], ['DE0-CV', 'de0-cv', '36960 0%', '73920 0%', '4 25%', '224 4%', 2632660]]) test(`the ${name}: the PLL kept by the synthesis, placed on an FPLL by nextpnr-mistral, its .rbf written; no warnings`, { timeout: 300000 }, async () => {
  const { dir, project } = pllProject(board);
  const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'trce', 'bitgen']);
  assert.equal(job.status, 'ok', job.lines.slice(-20).join('\n'));
  assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
  assert.deepEqual(section(job.lines, 'Device utilization (open synthesis):'), [`  Number of ALUTs: 56 out of ${aluts}`, `  Number of flip-flops: 57 out of ${ffs}`,
    '  Number of carry cells: 54', '  Number of global clock buffers: 2', `  Number of PLLs: 1 out of ${plls}`, `  Number of IOs: 9 out of ${ios}`]);
  assert.deepEqual(section(job.lines, 'Device utilization (nextpnr-mistral):').filter(l => /altera_pll|CLKENA/.test(l)), ['  MISTRAL_CLKENA: 2 out of 2 100%', `  altera_pll: 1 out of ${plls}`]);
  assert.ok(job.lines.includes(`Bitstream: build/top.rbf (${rbf} bytes, nextpnr-mistral's)`));
  // each output's clock against its own frequency, in the log, in the Design Summary's timing and in the report
  const clocks = job.lines.filter(l => /^Clock /.test(l)).map(l => l.replace(/: [\d.]+ MHz/, ': N MHz')).sort();
  assert.deepEqual(clocks, ['Clock u_clk.outclk[0]: N MHz (met, 100 MHz asked)', 'Clock u_clk.outclk[1]: N MHz (met, 25 MHz asked)']);
  const report = JSON.parse(fs.readFileSync(path.join(dir, 'build/open/report.json'), 'utf8'));
  assert.equal(report.par.constraintsMet, true);
  assert.deepEqual(report.timing.constraints.map(c => [c.name, c.constraintMHz, c.required, c.timingErrors]).sort(), [['clock u_clk.outclk[0]', 100, 10, 0], ['clock u_clk.outclk[1]', 25, 40, 0]]);
  assert.match(fs.readFileSync(path.join(dir, 'build/open/timing.txt'), 'utf8'), /^Clock u_clk\.outclk\[1\]: [\d.]+ MHz \([\d.]+ ns\), .*25 MHz/m);
});

test('pllClocks: the nets of the PLLs\' outputs by every name they have, past their clock buffers too, a constant or an unused bit none; none without a PLL', () => {
  const netlist = cells => JSON.stringify({ modules: { top: { cells, netnames: { 'u.outclk': { bits: [5, 6] }, clk100: { bits: [5] }, clk: { bits: [2] }, led: { bits: [6, 9] }, buf: { bits: [7] }, other: { bits: [8] } } }, altera_pll: { cells: {}, netnames: {} } } });
  assert.deepEqual([...pllClocks(netlist({ u: { type: 'altera_pll', connections: { refclk: [2], outclk: [5, 6, '0'] } }, g: { type: 'MISTRAL_CLKBUF', connections: { A: [5], Q: [7] } }, h: { type: 'MISTRAL_CLKBUF', connections: { A: [2], Q: [8] } } }), 'top')],
    ['u.outclk[0]', 'u.outclk[1]', 'clk100', 'led[0]', 'buf']);
  assert.deepEqual([...pllClocks(netlist({ u: { type: 'MISTRAL_FF', connections: { CLK: [2], Q: [5] } } }), 'top')], []);
  assert.deepEqual([...pllClocks(netlist({}), 'other')], []);
});

test('a 5CEBA2, the DE0-CV\'s smaller sister: nextpnr-mistral refuses the PLL (its part not measured against Quartus), the step\'s error with its hint', { timeout: 300000 }, async () => {
  const { dir, project } = pllProject('de0-cv');
  project.device = { ...project.device, part: '5ceba2' };
  const job = await silinxFlow(dir, project, ['synth', 'translate', 'par']);
  assert.equal(job.status, 'error');
  const refusal = 'PLL \'u_clk_u_pll\': PLLs are supported on the 5CSEBA6U23I7, the 5CSEMA5F31C6 and the 5CEBA4F23C7 only (the devices whose PLL settings were compared with Quartus\'s), not on 5CEBA2F23C7.';
  assert.deepEqual(job.lines.slice(job.lines.findIndex(l => /^ERROR:Silinx - nextpnr-mistral failed/.test(l))).slice(0, 4), [
    `ERROR:Silinx - nextpnr-mistral failed: nextpnr stopped on an error: ${refusal}`, `  ERROR: ${refusal}`, PLL_HINT, '=== SILINX FAILED par (exit 1) ===']);
  assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
});

test('an altera_pll written by hand with a phase shift or a duty cycle: refused by nextpnr-mistral, the output said, with the hint; no .rbf', { timeout: 300000 }, async () => {
  for (const [from, to] of [[/\.phase_shift1( *)\("0 ps"\)/, '.phase_shift1("2500 ps")'], [/\.duty_cycle1( *)\(50\)/, '.duty_cycle1(25)']]) {
    const { dir, project } = pllProject('de10-nano'), file = path.join(dir, 'src/clkgen.v'), was = fs.readFileSync(file, 'utf8');
    assert.match(was, from);
    fs.writeFileSync(file, was.replace(from, to));
    const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
    assert.equal(job.status, 'error');
    const refusal = 'PLL \'u_clk_u_pll\': output 1 asks for a phase shift or a duty cycle other than 50 %, which this build does not support.';
    assert.deepEqual(job.lines.slice(job.lines.findIndex(l => /^ERROR/.test(l))).slice(0, 4), [
      `ERROR:Silinx - nextpnr-mistral failed: nextpnr stopped on an error: ${refusal}`, `  ERROR: ${refusal}`, PLL_HINT, '=== SILINX FAILED par (exit 1) ===']);
    assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
    assert.equal(fs.existsSync(path.join(dir, 'build/top.rbf')), false);
  }
});
