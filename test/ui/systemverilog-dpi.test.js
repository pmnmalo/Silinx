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

// the DPI's part 2 (#8852): an imported task's output argument, the C calling a function the test bench exports
const TB2 = [
  'module tb_dpi2;',
  '  import "DPI-C" task check(input int a, output int got);',
  '  import "DPI-C" function int expect_of(int a);',
  '  export "DPI-C" function ref_of;',
  '  function int ref_of(int a); return a + 1; endfunction',
  '  int got;',
  '  initial begin',
  '    check(4, got);',
  '    $display("got=%0d expect=%0d", got, expect_of(4));',
  '  end',
  'endmodule',
  '',
].join('\n');
const MODEL2 = 'int ref_of(int a);\nint check(int a, int *got) { *got = a + 1; return 0; }\nint expect_of(int a) { return ref_of(a) * 10; }\n';

uiTest('#8852 Simulate Behavioral Model: an imported task\'s output argument, the C calling the test bench\'s exported function', E, async (page) => {
  await makeProject(env, { name: 'SvDpi2', top: 'blink', simTop: 'tb_dpi2', files: { 'xc3s250e/src/blink.v': BLINK, 'xc3s250e/sim/tb_dpi2.sv': TB2, 'xc3s250e/sim/check.c': MODEL2 },
    roles: { 'xc3s250e/sim/tb_dpi2.sv': 'sim', 'xc3s250e/sim/check.c': 'sim' } });
  await page.openProject('SvDpi2');
  await page.eval(() => window.SilinxApp.runSimulation('tb_dpi2'));
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_dpi2' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'SSim ran', timeout: 30000 });
  const lines = await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].map((d) => ({ text: d.textContent, cls: d.className })));
  const texts = lines.map((l) => l.text);
  assert.ok(texts.includes('got=5 expect=50'), texts.join('\n'));
  assert.deepEqual(lines.filter((l) => /k-(warning|error|failure)/.test(l.cls)).map((l) => l.text), [], 'no warning in SSim');
  // (the C file calling a SystemVerilog function is no HLS source: its HDL's error, and the simulation says it is left
  // out, #8865)
  assert.deepEqual((await page.consoleText()).split('\n').filter((t) => /WARNING|ERROR/.test(t)), [
    'ERROR:SilinxC - "xc3s250e/sim/check.c" Line 3: \'ref_of\' is declared but not defined',
    'WARNING:Silinx - "xc3s250e/sim/check.c": not in the hierarchy of the top module \'tb_dpi2\': left out, its 1 error not checked (Check Syntax shows them)',
  ]);
});

// the DPI's part 3 (#8852): a fixed-size array and a vector over 64 bits (svdpi.h's svBitVecVal words)
const TB3 = [
  'module tb_dpi3;',
  '  import "DPI-C" function int sum(input int a[3]);',
  '  import "DPI-C" function void swap(input bit [127:0] x, output bit [127:0] y);',
  '  int a[3]; bit [127:0] y;',
  '  initial begin',
  '    a[0] = 1; a[1] = 20; a[2] = 300;',
  "    swap(128'h11111111_22222222_33333333_44444444, y);",
  '    $display("%0d %h", sum(a), y);',
  '  end',
  'endmodule',
  '',
].join('\n');
const MODEL3 = '#include "svdpi.h"\nint sum(const int *a) { return a[0] + a[1] + a[2]; }\nvoid swap(const svBitVecVal *x, svBitVecVal *y) { for (int i = 0; i < 4; i++) y[i] = x[3 - i]; }\n';

uiTest('#8852 Simulate Behavioral Model: a C array and a 128-bit vector as svBitVecVal words', E, async (page) => {
  await makeProject(env, { name: 'SvDpi3', top: 'blink', simTop: 'tb_dpi3', files: { 'xc3s250e/src/blink.v': BLINK, 'xc3s250e/sim/tb_dpi3.sv': TB3, 'xc3s250e/sim/vec.c': MODEL3 },
    roles: { 'xc3s250e/sim/tb_dpi3.sv': 'sim', 'xc3s250e/sim/vec.c': 'sim' } });
  await page.openProject('SvDpi3');
  await page.eval(() => window.SilinxApp.runSimulation('tb_dpi3'));
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_dpi3' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'SSim ran', timeout: 30000 });
  const lines = await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-console .isim-ln')].map((d) => ({ text: d.textContent, cls: d.className })));
  const texts = lines.map((l) => l.text);
  // (321; the words reversed: x's most significant word y's least)
  assert.ok(texts.includes('321 44444444333333332222222211111111'), texts.join('\n'));
  assert.deepEqual(lines.filter((l) => /k-(warning|error|failure)/.test(l.cls)).map((l) => l.text), [], 'no warning in SSim');
  // (svdpi.h is the DPI's, no HLS header: the file is no HLS source, its HDL's errors, left out of the hierarchy, #8865)
  assert.deepEqual((await page.consoleText()).split('\n').filter((t) => /WARNING|ERROR/.test(t)), [
    'ERROR:SilinxC - "xc3s250e/sim/vec.c" Line 1: the header \'svdpi.h\' is not one of Silinx HLS\'s (ap_int.h, ap_fixed.h, stdint.h, stdbool.h, stdio.h, stdlib.h, string.h, math.h, stddef.h, limits.h, assert.h)',
    'ERROR:SilinxC - "xc3s250e/sim/vec.c" Line 3: a type expected, not \'svBitVecVal\'',
    'WARNING:Silinx - "xc3s250e/sim/vec.c": not in the hierarchy of the top module \'tb_dpi3\': left out, its 2 errors not checked (Check Syntax shows them)',
  ]);
});
