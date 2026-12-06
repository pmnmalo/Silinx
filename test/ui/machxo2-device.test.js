// UI: a MachXO2 or MachXO3 device in the interface (#6184): the picker with their parts, packages and speed grades and the
// synthesis locked, the processes of its toolchain only (no Map, no simulation models; Configure Target Device, #6200; Emulate,
// #3704), its constraints LPF, Generate Programming File to its .bit (nextpnr-machxo2 and ecppack) with no warnings in the
// server's real flow, and the Design Summary's reports, in English and Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const BLINKY = 'module blinky(input clk, output reg [1:0] led);\n  reg [23:0] c = 0;\n  always @(posedge clk) begin c <= c + 1; led <= c[23:22]; end\nendmodule\n';
const PINS = 'LOCATE COMP "clk" SITE "C8";\nLOCATE COMP "led[0]" SITE "H11";\nLOCATE COMP "led[1]" SITE "J13";\nFREQUENCY PORT "clk" 12 MHZ;\n';

uiTest('#6184 Design Properties: the MachXO2 and the MachXO3, their parts, packages and speeds, their synthesis locked', E, async (page) => {
  await makeProject(env, { name: 'XoPick', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, files: { 'src/blinky.v': BLINKY }, top: 'blinky' });
  await page.openProject('XoPick');
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  const state = (family, part) => page.eval((f, p) => {
    const sel = (l) => [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent === l).nextElementSibling;
    const fam = sel('Family:'); fam.value = f; fam.dispatchEvent(new Event('change'));
    if (p) { const d = sel('Device:'); d.value = p; d.dispatchEvent(new Event('change')); }
    return { name: fam.selectedOptions[0].textContent, parts: [...sel('Device:').options].map((o) => o.value), part: sel('Device:').value,
      packages: [...sel('Package:').options].map((o) => o.value), speeds: [...sel('Speed:').options].map((o) => o.value), synth: sel('Toolchain:').value, synthOff: sel('Toolchain:').disabled };
  }, family, part);
  assert.deepEqual(await state('machxo2', 'lcmxo2-1200ze'), { name: 'MachXO2', parts: ['lcmxo2-640uhc', 'lcmxo2-1200hc', 'lcmxo2-1200ze'], part: 'lcmxo2-1200ze',
    packages: ['uwg25', 'sg32', 'tg100', 'tg144', 'mg132'], speeds: ['-1', '-2', '-3'], synth: 'silinx', synthOff: true });
  assert.deepEqual(await state('machxo3', 'lcmxo3lf-6900c'), { name: 'MachXO3', parts: ['lcmxo3l-4300c', 'lcmxo3lf-4300c', 'lcmxo3l-6900c', 'lcmxo3lf-6900c', 'lcmxo3lf-6900e'], part: 'lcmxo3lf-6900c',
    packages: ['bg256', 'bg324', 'bg400'], speeds: ['-5', '-6'], synth: 'silinx', synthOff: true });
  await page.dialogButton('Cancel');
});

uiTest('#6184 a MachXO3 project: its processes, Generate Programming File to its .bit with no warnings, the Design Summary; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'XoRun', device: { family: 'machxo3', part: 'lcmxo3lf-6900c', package: 'bg256', speed: '-5' }, files: { 'lcmxo3lf_6900c/src/blinky.v': BLINKY, 'lcmxo3lf_6900c/constraints/top.lpf': PINS },
    top: 'blinky', constraints: 'lcmxo3lf_6900c/constraints/top.lpf', synthTool: 'silinx' });
  await page.openProject('XoRun');
  await page.setView('impl');
  await page.treeRow('#hier', 'blinky');
  const labels = await page.eval(() => [...document.querySelectorAll('#procs .row')].map((x) => x.textContent.trim().replace(/^▾/, '')));
  // (Configure Target Device: its SRAM, #6200, test/ui/program-open.test.js)
  for (const present of ['Implement Design', 'Generate Programming File', 'Generate Post-Place & Route Static Timing', 'Emulate', 'Emulate Behavioral Model (RTL)', 'Configure Target Device']) assert.ok(labels.includes(present), `${present}: ${labels}`);
  for (const absent of ['Map', 'Generate Post-Synthesis Simulation Model', 'Generate Post-Place & Route Simulation Model', 'Emulate Post-Synthesis Model']) {
    assert.ok(!labels.includes(absent), `${absent}: ${labels}`);
  }
  await page.treeRow('#procs', 'Generate Programming File', { dbl: true, exact: true });
  await page.waitConsole(/Process "Generate Programming File" (completed successfully|failed)/, { timeout: 120000 }).catch(async (e) => { throw new Error(`${e.message}\n${(await page.consoleText()).slice(-2500)}`); });
  const text = await page.consoleText();
  assert.deepEqual(text.split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
  assert.match(text, /Bitstream: build\/blinky\.bit \(191836 bytes, ecppack\)/);
  assert.match(text, /Clock clk: [\d.]+ MHz \(met, 12 MHz asked\)/);

  await page.eval(() => window.SilinxApp.openSummary());
  const summary = (caption) => page.waitFor((c) => {
    const t = [...document.querySelectorAll('.summary-table')].find((x) => x.querySelector('caption')?.textContent === c);
    return t ? [...t.querySelectorAll('tr')].map((tr) => [...tr.children].map((x) => x.textContent)) : null;
  }, [caption], { what: caption });
  assert.deepEqual(await summary('Detailed Reports'), [['Report Name', 'Status'], ['Synthesis Report (Yosys)', 'Current'], ['Routed Design (Trellis configuration)', 'Current'], ['Static Timing Report', 'Current']]);
  assert.deepEqual(await summary('Programming File'), [['Bitstream', `build/blinky.bit (${Math.round(191836 / 1024)} KB)`]]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.deepEqual((await summary('Relatórios Detalhados')).slice(1).map((x) => x[0]), ['Relatório de Síntese (Yosys)', 'Projeto Encaminhado (configuração Trellis)', 'Relatório de Temporização Estática']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});
