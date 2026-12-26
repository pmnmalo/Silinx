// UI (#10174): a project opened after another has its own processes in the side panel as soon as it is open, whatever its
// bench holds (a circuit, an FPGA, a processor board, several devices): drawn as its opening begins, still empty (#10093),
// then once it is read. A processor board's, with no module to select and no top, had no Simulate Device. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the project opened by the page alone (page.openProject shows the Design tab after): the processes shown in the
// Simulation tab and the Processes pane as its opening ends, the same drawn again, and how many times they were drawn
// once its Design rows were there
const opened = (page, name) => page.eval(async (n) => {
  const rows = () => ['.task-sim-system', '#procs'].map((s) => [...document.querySelectorAll(`${s} .row .lbl`)].map((l) => l.textContent.trim()));
  let drawn = 0;
  const count = () => { if (window.Silinx.project?.name === n && document.querySelector('#hier .row')) drawn++; };
  addEventListener('silinx:processes-drawn', count);
  await window.SilinxApp.openProject(n);
  removeEventListener('silinx:processes-drawn', count);
  const shown = rows();
  (await import('/js/processes.js')).renderProcesses();
  return { shown, again: rows(), drawn };
}, name);

uiTest('#10174 a project opened after another: its own processes once it is open, a circuit\'s, an FPGA\'s, a processor board\'s, several devices\'', E, async (page) => {
  const KINDS = [['OpFpga', 'blinky-fpga'], ['OpUno', 'blinky-arduino'], ['OpCirc', 'gates-circuit'], ['OpUno', null], ['OpSys', 'uart-avr'], ['OpUno', null], ['OpFpga', null]];
  for (const [name, template] of KINDS) if (template) await makeProject(env, { name, template });
  await page.openProject('OpFpga');
  // (twice: the second time every module a tree loads on first use, which draws it again, is in)
  for (const round of [1, 2]) {
    for (const [name] of KINDS.slice(1)) {
      const r = await opened(page, name);
      assert.deepEqual(r.shown, r.again, `${name}, round ${round}: as drawn again`);
      if (name === 'OpUno') assert.ok(r.shown[0].includes('Simulate Device'), `OpUno, round ${round}: ${r.shown[0].join(', ')}`);
      if (name === 'OpUno' && round === 2) assert.equal(r.drawn, 1, 'drawn once when read');
      if (name === 'OpCirc' || name === 'OpFpga') assert.deepEqual(r.shown[0], [], `${name}: nothing of the project before`);
    }
  }
  // the tab itself, by the user's click
  await page.eval(() => window.SilinxApp.openProject('OpUno'));
  await page.click('#left-tabs .tab[data-page="sim"]');
  assert.ok(await page.eval(() => [...document.querySelectorAll('.task-sim-system .row .lbl')].some((l) => l.textContent.trim() === 'Simulate Device' && l.getClientRects().length)), 'Simulate Device seen');
  assert.deepEqual(page.console.filter((c) => ['warning', 'warn', 'error'].includes(c.type)).map((c) => c.text), []);
  assert.doesNotMatch(await page.consoleText(), /^\s*(ERROR|WARNING)/m);
});
