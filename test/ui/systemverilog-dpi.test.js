// UI: a SystemVerilog test bench's DPI (#8852, #8664 phase 7): Simulate Behavioral Model on a test bench that imports a
// C function of the project (import "DPI-C"), run by Silinx's C interpreter: its printf and the test bench's $display in
// SSim's console, in order, and no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const BLINK = 'module blink(input clk, output reg led);\n  always @(posedge clk) led <= ~led;\nendmodule\n';
const TB = [
  'module tb_dpi;',
  '  import "DPI-C" function int model(int a);',
  '  initial begin',
  '    for (int k = 2; k <= 3; k++) $display("model(%0d)=%0d", k, model(k));',
  '  end',
  'endmodule',
  '',
].join('\n');
const MODEL = '#include <stdio.h>\nint calls = 0;\nint model(int a) { calls++; printf("model call %d\\n", calls); return a * a; }\n';

uiTest('#8852 Simulate Behavioral Model: a test bench calls the project\'s C through the DPI, its printf in SSim\'s console', E, async (page) => {
  await makeProject(env, { name: 'SvDpi', top: 'blink', simTop: 'tb_dpi', files: { 'xc3s250e/src/blink.v': BLINK, 'xc3s250e/sim/tb_dpi.sv': TB, 'xc3s250e/sim/model.c': MODEL },
    roles: { 'xc3s250e/sim/tb_dpi.sv': 'sim', 'xc3s250e/sim/model.c': 'sim' } });
  await page.openProject('SvDpi');
  await page.eval(() => window.SilinxApp.runSimulation('tb_dpi'));
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_dpi' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'SSim ran', timeout: 30000 });
  const lines = await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].map((d) => ({ text: d.textContent, cls: d.className })));
  const texts = lines.map((l) => l.text);
  const at = texts.indexOf('model call 1');
  assert.ok(at >= 0, texts.join('\n'));
  assert.deepEqual(texts.slice(at, at + 4), ['model call 1', 'model(2)=4', 'model call 2', 'model(3)=9']);
  assert.deepEqual(lines.filter((l) => /k-(warning|error|failure)/.test(l.cls)).map((l) => l.text), [], 'no warning');
});
