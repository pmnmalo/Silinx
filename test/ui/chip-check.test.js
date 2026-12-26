// UI: Check for a Chip (#11127, web/js/chip-check.js): a module's right-click command: Check Syntax, then the chip's checks, their
// messages in the console and the Errors tab; the design corrected, no message left; Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FILE = 'xc3s250e/src/cnt.v';
const CNT = t => `module cnt (input clk, input rst, output reg [3:0] q = 0, output reg t = 0);\n  always @(posedge clk) begin\n    if (rst) q <= 0; else q <= q + 1'b1;\n    ${t}\n  end\nendmodule\n`;
const run = async (page, label) => { await page.treeRow('#hier', 'cnt', { right: true }); await page.click('body > .menu-popup .mi', { text: label }); };
const last = (page) => page.eval(() => { const l = window.__console().split('\n'), i = l.lastIndexOf('Started : "Check for a Chip" of cnt.'); return l.slice(i).filter(Boolean); });

uiTest('#11127 Check for a Chip: a register the reset leaves out, an error with its line; corrected, none; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ChipUi', top: 'cnt', files: { [FILE]: CNT('t <= ~t;') } });
  await makeProject(env, { name: 'ChipOk', top: 'cnt', files: { [FILE]: CNT('if (rst) t <= 0; else t <= ~t;') } });
  await page.openProject('ChipUi');
  await run(page, 'Check for a Chip');
  await page.waitConsole(/Process "Check for a Chip" failed/, { timeout: 30000 });
  assert.deepEqual(await last(page), ['Started : "Check for a Chip" of cnt.',
    `ERROR:Silinx - "${FILE}" Line 1: Register <t> has a known value at the start of the simulation, and an unknown one on a chip: the reset rst does not set it.`,
    'The reset is rst, active high.', 'Process "Check for a Chip" failed (1 error(s), 0 warning(s))']);
  // (the Errors tab in front, the message its one row)
  await page.waitFor(() => document.querySelector('#console-tabs .tab.active')?.dataset.page === 'errors', [], { what: 'the Errors tab in front' });
  const rows = () => page.eval(() => [...document.querySelectorAll('#console-errors .diag')].map((d) => d.textContent));
  const [row, ...more] = await rows();
  assert.deepEqual([more, row.includes('Register <t> has a known value')], [[], true], row);
  // Portuguese: the message drawn again; the corrected design, its command and its lines
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitConsole(/O registo <t> tem um valor conhecido no início da simulação e um valor desconhecido num chip: o reset rst não o inicializa\./, { timeout: 10000 });
  await page.openProject('ChipOk');
  await run(page, 'Verificar para um Chip');
  await page.waitConsole(/"ChipOk"[\s\S]*O reset é rst, ativo a 1\.\n+[^\n]*Verificar para um Chip[^\n]*sucesso/, { timeout: 30000 });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await last(page), ['Started : "Check for a Chip" of cnt.', 'The reset is rst, active high.', 'Process "Check for a Chip" completed successfully']);
  assert.deepEqual(await rows(), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 120000 });
