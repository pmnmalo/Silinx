// UI: the Design Summary's tip and Product Version (#6940): the Silinx toolchain's for a Spartan-3E project, Intel Quartus
// Prime's for an Intel device's on the local server, before any build (they said Xilinx ISE 14.7 there, XST's flow their
// fallback until #6940), never Xilinx ISE; the tip in Portuguese. No warning, no error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const tip = (page) => page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) div')].map((d) => d.textContent).find((t) => /^(Tip|Dica): /.test(t)) || null, [], { what: 'the summary\'s tip' });
// (the Product Version row's flow: the project's tool before any build, Xilinx ISE's only for an old build's reports, #6940)
const version = (page) => page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .summary-table th')].find((t) => t.textContent === 'Product Version:')?.nextElementSibling?.textContent.replace(/^\S+ \S+ /, '') || null, [], { what: 'Product Version' });
const problems = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));

uiTest('the Design Summary\'s tip: the Silinx toolchain\'s, Intel Quartus Prime\'s on an Intel device, never Xilinx ISE; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TipS3e', template: 'blinky-fpga', board: 'basys2' });
  await page.openProject('TipS3e');
  await page.eval(() => window.SilinxApp.openSummary());
  assert.equal(await tip(page), 'Tip: double-click a process of the Implementation tab to run it. Simulation runs entirely inside Silinx; synthesis and implementation use the Silinx toolchain (no ISE): Toolchain Settings (the gear in the toolbar).');
  assert.equal(await version(page), '(Silinx toolchain, no ISE)');
  await makeProject(env, { name: 'TipIntel', board: 'de10-lite', device: { family: 'max10', part: '10m50da', package: 'f484', speed: 'c7g' }, top: 'top',
    files: { 'de10_lite/src/top.v': 'module top(input clk, input [1:0] sw, output reg [1:0] led);\n  always @(posedge clk) led <= sw;\nendmodule\n' } });
  await page.openProject('TipIntel');
  await page.eval(() => window.SilinxApp.openSummary());
  const intel = 'Tip: double-click a process of the Implementation tab to run it. Simulation runs entirely inside Silinx; synthesis and implementation of the Intel FPGAs use Intel Quartus Prime Lite (Toolchain Settings (the gear in the toolbar)).';
  await page.waitFor((t) => [...document.querySelectorAll('.doc:not([hidden]) div')].some((d) => d.textContent === t), [intel], { what: 'Quartus\'s tip' });
  assert.equal(await version(page), '(Intel Quartus Prime flow)');
  assert.doesNotMatch(await page.eval(() => document.querySelector('.doc:not([hidden])').innerText), /Xilinx ISE/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) div')].some((d) => d.textContent === 'Dica: faça duplo clique num processo do separador Implementação para o executar. A simulação corre inteiramente no Silinx; a síntese e a implementação das FPGAs Intel usam o Intel Quartus Prime Lite (Definições da Toolchain (a roda dentada da barra de ferramentas)).'), [], { what: 'in Portuguese' });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await problems(page), []);
});
