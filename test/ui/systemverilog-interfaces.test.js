// UI: SystemVerilog's interfaces (#8034, phase 6): an interface's file and its modules' files in the editor with no mark
// (each file read alone, as the editor lints it), Check Syntax of the top with no warning; a class refused, its error
// marked on its line and in the console, with its message. No error in the page's console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function open(page, path) {
  await page.eval((f) => window.SilinxApp.openFile(f), path);
  await page.waitFor((f) => window.Silinx.active?.id === `file:${f}` && window.Silinx.active.editor, [path], { what: path });
}
const marked = (page) => page.eval(() => window.Silinx.active.editor.diagnostics().map((d) => `${d.severity}:${d.line}: ${d.message}`));
const lastCheck = async (page) => { const t = await page.consoleText(); return t.slice(t.lastIndexOf('Started : "Check Syntax')).split('\n').filter(Boolean).slice(1); };

const FILES = {
  'basys2/src/bus_if.sv': 'interface bus_if #(parameter W = 8) (input logic clk);\n  logic [W-1:0] data;\n  logic valid;\n  modport master (output data, valid, input clk);\n  modport slave (input data, valid, clk);\nendinterface\n',
  'basys2/src/parts.sv': 'module producer (bus_if.master b);\n  always_ff @(posedge b.clk) begin b.data <= b.data + 1; b.valid <= 1\'b1; end\nendmodule\nmodule consumer (bus_if.slave b, output logic [7:0] last);\n  always_ff @(posedge b.clk) if (b.valid) last <= b.data;\nendmodule\n',
  'basys2/src/top.sv': 'module top (input logic clk, output logic [7:0] led);\n  bus_if bus (.clk(clk));\n  producer p (.b(bus));\n  consumer c (.b(bus.slave), .last(led));\nendmodule\n',
};

uiTest('#8034 SystemVerilog\'s interfaces: no mark in the editor, Check Syntax clean; a class refused, marked and said', E, async (page) => {
  await makeProject(env, { name: 'SvIfc', board: 'basys2', files: FILES, top: 'top' });
  await page.openProject('SvIfc');
  await page.showMessages();
  for (const f of Object.keys(FILES)) {
    await open(page, f);
    await page.eval(() => new Promise((r) => setTimeout(r, 1200)));   // (the lint's delay)
    assert.deepEqual(await marked(page), [], f);
  }
  await page.eval(async () => (await import('/js/processes.js')).checkSyntax('top'));
  await page.waitConsole(/Process "Check Syntax" (completed successfully|failed)[^\n]*$/);
  assert.deepEqual(await lastCheck(page), ['Analyzing Verilog file "basys2/src/bus_if.sv" into library work', 'Analyzing Verilog file "basys2/src/parts.sv" into library work',
    'Analyzing Verilog file "basys2/src/top.sv" into library work', 'Elaborating top module <top>: 5 signals, 3 processes.', 'Process "Check Syntax" completed successfully']);
  // a SystemC DPI import: refused, its message on its line (a program block was the example before #8814, a covergroup
  // before #8829, a C function's import "DPI-C" before #8852: all simulated since)
  await env.server.api('PUT', `/api/projects/SvIfc/file?path=${encodeURIComponent('basys2/src/stim.sv')}`, 'import "DPI-SC" function int f(input int a);\n');
  await page.eval(() => window.SilinxApp.reloadProject());
  await page.waitFor(() => window.Silinx.fileTree.includes('basys2/src/stim.sv'), [], { what: 'stim.sv in the project' });
  await open(page, 'basys2/src/stim.sv');
  await page.waitFor(() => window.Silinx.active.editor.diagnostics().length > 0, [], { what: 'the import\'s mark', timeout: 8000 });
  const msg = "'import \"DPI-SC\"': a SystemC function imported (Silinx imports C functions: import \"DPI-C\"), of SystemVerilog's verification language, which Silinx does not support: it simulates and synthesizes the design constructs (modules, interfaces, always_ff / always_comb, packages); write a test bench as a module with initial blocks, tasks and $display";
  assert.deepEqual(await marked(page), [`error:1: ${msg}`]);
  await page.eval(async () => (await import('/js/processes.js')).checkSyntax('top'));
  await page.waitConsole(/Process "Check Syntax" failed[^\n]*$/);
  assert.deepEqual(await lastCheck(page), ['Analyzing Verilog file "basys2/src/bus_if.sv" into library work', 'Analyzing Verilog file "basys2/src/parts.sv" into library work',
    'Analyzing Verilog file "basys2/src/top.sv" into library work', 'Analyzing Verilog file "basys2/src/stim.sv" into library work',
    `ERROR:HDLCompiler - "basys2/src/stim.sv" Line 1: ${msg}`, 'Process "Check Syntax" failed (1 error(s), 0 warning(s))']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
