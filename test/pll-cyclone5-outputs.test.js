// The outputs of a Cyclone V PLL the Silinx toolchain routes, by its reference's pin (#9614, cyclone5-pll-pins.js): the check
// before the place and route on netlists (only the outputs used counted, the reference followed through its buffers, a pin or a
// part not measured left alone), and a design with five outputs built on the DE10-Nano from fpga_clk2_50 (PIN_Y13,
// which routes eight) and on the DE0-CV from clk (PIN_M9, eight), and refused from the DE10-Nano's clk (PIN_V11, four) and the
// DE1-SoC's (PIN_AF14, four) with the PLL, the pin and the number said, nextpnr not run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MISTRAL_TARGETS, exampleProject, silinxFlow } from './examples-lib.mjs';
import { clockModule, clockPlanner } from '../core/clocking.js';
import { resolveBoard } from '../core/devices.js';
import { pllOutputErrors, pllPinOutputs, boardPllClocks } from '../packages/silinx-fpga/src/cyclone5-pll-pins.js';
import { PLL_OUTPUTS_HINT } from '../packages/silinx-fpga/src/open-flow-mistral.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-pll-cyclone5-outputs-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const NANO = '5CSEBA6U23I7', SOC = '5CSEMA5F31C6', CV = '5CEBA4F23C7', OTHER = '5CEBA2F23C7';

test('the pins measured: four outputs or eight; another pin or part none; a board\'s clocks', () => {
  assert.deepEqual(['V11', 'PIN_V12', 'pin_e11', 'D12', 'Y13', 'Y15', 'W21', 'Y24'].map(p => pllPinOutputs(NANO, p)), [4, 4, 4, 4, 8, 8, 8, 8]);
  assert.deepEqual([pllPinOutputs(NANO, 'W15'), pllPinOutputs(NANO, undefined), pllPinOutputs(OTHER, 'M9')], [null, null, null]);
  // (the boards' own clocks, their main one first)
  const clocks = (model, id) => boardPllClocks(model, resolveBoard(id)).map(c => `${c.port} ${c.pin} ${c.outputs}`);
  assert.deepEqual(clocks(SOC, 'de1-soc'), ['clk PIN_AF14 4', 'clock2_50 PIN_AA16 8', 'clock3_50 PIN_Y26 8', 'clock4_50 PIN_K14 4']);
  assert.deepEqual(clocks(CV, 'de0-cv'), ['clk PIN_M9 8', 'clock2_50 PIN_H13 8', 'clock3_50 PIN_E10 8', 'clock4_50 PIN_V15 8']);
  assert.deepEqual(boardPllClocks(NANO, { resources: [{ name: 'led', group: 'LEDs', pins: ['PIN_Y13'] }, { name: 'clk', group: 'Clock', pins: ['PIN_E11'] }, { name: 'x', group: 'Clock', pins: ['PIN_A1'] }] }), [{ port: 'clk', pin: 'PIN_E11', outputs: 4 }]);
  assert.deepEqual(boardPllClocks(NANO, null), []);
});

test('pllOutputErrors: the outputs used alone, the reference through its input and clock buffers, a bus\'s bit; what is not known left to nextpnr', () => {
  const outclk = [10, 11, 12, 13, 14, 15], net = (cells, ports = {}) => JSON.stringify({ modules: { top: { ports: { clk: { direction: 'input', bits: [2] }, ck: { direction: 'input', bits: [3, 4] }, ...ports }, cells } } });
  const pll = (refclk, out = outclk) => ({ type: 'altera_pll', connections: { refclk: [refclk], outclk: out } });
  const bufs = n => Object.fromEntries(outclk.slice(0, n).map((b, i) => [`b${i}`, { type: 'MISTRAL_CLKBUF', connections: { A: [b], Q: [b + 20] } }]));
  const said = (n, port, pin, most) => [`the PLL u.u_pll: ${n} of its outputs are used, and from its reference's pin ${pin} (${port}) the Silinx toolchain routes ${most} at most on the ${NANO}`];
  const pins = { clk: { loc: 'PIN_V11' }, 'ck[1]': { loc: 'PIN_E11' } }, errors = (text, model = NANO, p = pins) => pllOutputErrors(text, 'top', model, p);
  assert.deepEqual(errors(net({ 'u.u_pll': pll(2), ...bufs(5) })), said(5, 'clk', 'PIN_V11', 4));
  assert.deepEqual(errors(net({ 'u.u_pll': pll(2), ...bufs(4) })), []);   // (six outputs, four used)
  assert.deepEqual(errors(net({ 'u.u_pll': pll(2) }, { q: { direction: 'output', bits: outclk } })), said(6, 'clk', 'PIN_V11', 4));
  assert.deepEqual(errors(net({ 'u.u_pll': pll(2, [...outclk.slice(0, 4), '0', 'x']), ...bufs(6) })), []);
  const chain = { ib: { type: 'MISTRAL_IB', connections: { PAD: [4], O: [5] } }, cb: { type: 'MISTRAL_CLKBUF', connections: { A: [5], Q: [6] } } };
  assert.deepEqual(errors(net({ 'u.u_pll': pll(6), ...chain, ...bufs(6) })), said(6, 'ck[1]', 'PIN_E11', 4));
  assert.deepEqual(errors(net({ 'u.u_pll': pll(2), ...bufs(6) }), NANO, { clk: { loc: 'PIN_Y13' } }), []);
  // (no pin, a pin not measured, a reference of the fabric, another part, no PLL)
  for (const p of [null, {}, { clk: { loc: 'PIN_A1' } }]) assert.deepEqual(errors(net({ 'u.u_pll': pll(2), ...bufs(6) }), NANO, p), []);
  assert.deepEqual(errors(net({ 'u.u_pll': pll(99), ...bufs(6) })), []);
  assert.deepEqual(errors(net({ 'u.u_pll': pll(2), ...bufs(6) }), OTHER), []);
  assert.deepEqual(errors(net(bufs(2))), []);
});

// five clocks of the wizard's PLL, a counter on each, its reference on a pin
async function build(pin, board = 'de10-nano') {
  const outputs = [100, 50, 25, 20, 10].map((mhz, i) => ({ port: `c${i}`, mhz }));
  const spec = { wizard: 'clock', version: 1, name: 'clkgen', lang: 'verilog', family: 'cyclone5', inMHz: 50, input: 'clk_in', ibufg: false, reset: '', locked: 'locked', outputs };
  await clockPlanner(spec);
  const { dir, project } = exampleProject('blinky-fpga', MISTRAL_TARGETS.find(t => t.board === board), tmp);
  fs.rmSync(path.join(dir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src/clkgen.v'), clockModule(spec).code);
  fs.writeFileSync(path.join(dir, 'src/top.v'), `module top(input clk, output [7:0] led);\n  wire locked;\n${outputs.map(o => `  wire ${o.port}; reg [4:0] r${o.port} = 0; always @(posedge ${o.port}) r${o.port} <= r${o.port} + 1;\n`).join('')}`
    + `  clkgen u (.clk_in(clk), .locked(locked)${outputs.map(o => `, .${o.port}(${o.port})`).join('')});\n  assign led = {2'b0, locked, ${outputs.map(o => `r${o.port}[4]`).join(', ')}};\nendmodule\n`);
  const qsf = path.join(dir, project.constraints);
  fs.writeFileSync(qsf, fs.readFileSync(qsf, 'utf8').replace({ 'de10-nano': /PIN_V11\b/g, 'de1-soc': /PIN_AF14\b/g, 'de0-cv': /PIN_M9\b/g }[board], pin));
  Object.assign(project, { files: ['clkgen.v', 'top.v'].map(f => ({ path: `src/${f}`, lang: 'verilog', role: 'design' })), top: 'top' });
  return silinxFlow(dir, project, ['synth', 'translate', 'par']);
}

for (const [name, board, pin, port] of [['DE10-Nano', 'de10-nano', 'PIN_Y13', 'fpga_clk2_50'], ['DE0-CV', 'de0-cv', 'PIN_M9', 'clk']])
  test(`five outputs on the ${name}: placed and routed from ${port}, no warning`, { timeout: 300000 }, async () => {
    const job = await build(pin, board);
    assert.equal(job.status, 'ok', job.lines.slice(-20).join('\n'));
    assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
    assert.deepEqual(job.lines.filter(l => /^Clock /.test(l)).map(l => l.replace(/: [\d.]+ MHz/, '')).sort(), [100, 50, 25, 20, 10].map((f, i) => `Clock u.outclk[${i}] (met, ${f} MHz asked)`));
  });

for (const [name, board, pin, model] of [['DE10-Nano', 'de10-nano', 'PIN_V11', NANO], ['DE1-SoC', 'de1-soc', 'PIN_AF14', SOC]])
  test(`five outputs on the ${name} from clk: an error before the place and route, the PLL, the pin and the number said`, { timeout: 300000 }, async () => {
    const job = await build(pin, board);
    assert.equal(job.status, 'error');
    assert.deepEqual(job.lines.slice(job.lines.findIndex(l => /^ERROR/.test(l))), [
      `ERROR:Silinx - the PLL u_u_pll: 5 of its outputs are used, and from its reference's pin ${pin} (clk) the Silinx toolchain routes 4 at most on the ${model}`,
      PLL_OUTPUTS_HINT, '=== SILINX FAILED par (exit 1) ===', ...job.lines.slice(job.lines.indexOf('=== SILINX FAILED par (exit 1) ===') + 1)]);
    assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
  });
