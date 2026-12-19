// UI: Accellera's UVM library (#8665 part 3e): Simulate Behavioral Model on a test bench that uses UVM (`include
// "uvm_macros.svh", import uvm_pkg::*): the library read once from the local server (/vendor/uvm/) and compiled before
// it, a console line saying so; its test run by run_test, its uvm_info and the report's summary in SSim's console, no
// warning of Silinx's. Run Regression of isqrt-fpga with a UVM test bench
// added (#9113, examples/isqrt-sim's sim/tb_isqrt_uvm.sv, #9116): run with the library, as its other two.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const BLINK = 'module blink(input clk, output reg led);\n  always @(posedge clk) led <= ~led;\nendmodule\n';
const TB = [
  '`include "uvm_macros.svh"',
  'module tb_uvm;',
  '  import uvm_pkg::*;',
  '  class my_test extends uvm_test;',
  '    `uvm_component_utils(my_test)',
  '    function new(string name, uvm_component parent); super.new(name, parent); endfunction',
  '    task run_phase(uvm_phase phase);',
  '      phase.raise_objection(this);',
  '      `uvm_info("TEST", "hello from run_phase", UVM_LOW)',
  '      #10;',
  '      phase.drop_objection(this);',
  '    endtask',
  '  endclass',
  '  initial run_test("my_test");',
  'endmodule',
  '',
].join('\n');

uiTest('#8665 Simulate Behavioral Model: a UVM test bench, the library added; its test\'s uvm_info and the report summary in SSim\'s console', E, async (page) => {
  await makeProject(env, { name: 'SvUvm', top: 'blink', simTop: 'tb_uvm', files: { 'xc3s250e/src/blink.v': BLINK, 'xc3s250e/sim/tb_uvm.sv': TB },
    roles: { 'xc3s250e/sim/tb_uvm.sv': 'sim' } });
  await page.openProject('SvUvm');
  await page.eval(() => window.SilinxApp.runSimulation('tb_uvm'));
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_uvm' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'SSim ran', timeout: 120000 });
  const lines = await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].map((d) => ({ text: d.textContent, cls: d.className })));
  const texts = lines.map((l) => l.text);
  assert.ok(texts.includes('UVM_INFO xc3s250e/sim/tb_uvm.sv(9) @ 0: uvm_test_top [TEST] hello from run_phase'), texts.join('\n'));
  assert.ok(texts.includes('--- UVM Report Summary ---'), texts.join('\n'));
  assert.ok(texts.includes('UVM_ERROR :    0'), texts.join('\n'));
  assert.deepEqual(lines.filter((l) => /k-(warning|error|failure)/.test(l.cls)).map((l) => l.text), [], 'no warning in SSim');
  const con = (await page.consoleText()).split('\n');
  assert.ok(con.includes('Using Accellera\'s UVM library (uvm-core 2020.3.1, IEEE 1800.2-2020)'), con.join('\n'));
  // (SSim's prints mirrored there: UVM's own reports, its two warnings of UVM_NO_DPI and its summary's counts; none of
  // Silinx's)
  assert.deepEqual(con.filter((t) => /WARNING|ERROR/.test(t)), [
    'UVM_WARNING base/uvm_root.svh(549) @ 0: reporter [NO_DPI_USED] We are thinking of removing support for UVM_NO_DPI.  Please try this test without it and evaluate the impact',
    'UVM_WARNING base/uvm_traversal.svh(314) @ 0: reporter [NO_VISIT_CHECK] Because UVM_REGEX_NO_DPI is defined, no uvm component name constraints will be checked',
    'UVM_WARNING :    2', 'UVM_ERROR :    0',
  ]);
});

uiTest('#9113 Run Regression of isqrt-fpga with a UVM test bench: compiled with the library and passing, as its directed and random ones', E, async (page) => {
  const tb = fs.readFileSync(new URL('../../examples/isqrt-sim/sim/tb_isqrt_uvm.sv', import.meta.url), 'utf8');
  await makeProject(env, { name: 'UvmIsqrt', template: 'isqrt-fpga', files: { 'sim/tb_isqrt_uvm.sv': tb }, roles: { 'sim/tb_isqrt_uvm.sv': 'sim' } });
  await page.openProject('UvmIsqrt');
  await page.eval(() => import('/js/regression-run.js').then((m) => m.regressionProcess()));
  await page.waitConsole(/^Process "Run Regression" completed successfully$/m, { timeout: 300000 });
  const con = (await page.consoleText()).split('\n');
  assert.ok(con.includes('Using Accellera\'s UVM library (uvm-core 2020.3.1, IEEE 1800.2-2020)'), con.join('\n'));
  for (const l of ['passed: tb_isqrt at ', 'passed: tb_isqrt_random at ', 'passed: tb_isqrt_uvm at 10670 ns',
    'Regression: 3 checks, 3 passed, 0 failed, 0 did not finish, 0 did not run; the plan: 2 of 2 items done.']) assert.ok(con.some((x) => x.startsWith(l)), `${l}\n${con.join('\n')}`);
});
