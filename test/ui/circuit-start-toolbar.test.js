// UI: a project started as a Circuit is not limited by how it was started (#8129: a project is what its bench holds,
// #6906, #7892): the task bar's every task shown and enabled, the main toolbar's every step shown, Simulate and Try it enabled with nothing drawn yet and running its
// bench's circuit, Implement and Program disabled with the reason (an FPGA's); the same in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const steps = page => page.eval(() => [...document.querySelectorAll('#toolbar .m-step')].filter(b => !b.hidden)
  .map(b => [b.dataset.step, b.textContent, b.disabled, b.disabled ? b.title : '']));
const tasks = page => page.eval(() => [...new Map([...document.querySelectorAll('.task-btn')].filter(b => !b.hidden && !b.disabled)
  .map(b => [b.dataset.task, b.dataset.title])).entries()]);
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));

uiTest('#8129 regression: New Project started as a Circuit: Simulate and Try it shown and enabled, Try it runs its bench; Implement and Program say why they are off; in English and in Portuguese', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.click('.dlg-overlay .kind-card[data-kind=design] input');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Started');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Started' && document.documentElement.dataset.projectKind === 'design', [], { what: 'project Started open, no device on its bench' });
  // (nothing drawn yet: no top, no module selected; before, the task bar's Implement hidden, Try it, Implement
  // and Program hidden in the toolbar's steps, Simulate's disabled)
  assert.deepEqual(await page.eval(() => [window.Silinx.project.top, window.Silinx.project.onBench]), ['', []]);
  await page.waitFor(() => [...document.querySelectorAll('#task-switch .task-btn, .task-btn')].every(b => !b.hidden && !b.disabled), [], { what: 'every task shown and enabled' });
  assert.deepEqual(await tasks(page), [['edit', 'Design'], ['sim', 'Simulate'], ['impl', 'Implement'], ['collab', 'Collaborate']]);   // (Implement and Collaborate: Design's tabs, #8388)
  assert.equal(await page.eval(() => document.getElementById('task-procs-tab').hidden), false, 'the Implementation tab there (#8129)');
  const why = 'Place an FPGA on the bench to implement or program it';
  assert.deepEqual(await steps(page), [
    ['check', 'Check', true, 'Check Syntax of the selected module'], ['simulate', 'Simulate', false, ''], ['implement', 'Implement', true, why],
    ['try', 'Try it', false, ''], ['program', 'Program', true, why]]);
  // Try it (the toolbar's step): its bench opened, its circuit running
  await page.eval(() => document.querySelector('#toolbar .m-step[data-step=try]').click());
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor?.simulating(), [], { what: 'the bench\'s Try it running', timeout: 60000 });
  assert.match(await page.consoleText(), /Try it: the bench/);
  // Simulate, with no module: the bench's circuit simulated (on again after it is stopped)
  await page.eval(() => window.SilinxApp.findDoc('circ:bench.circ.json').circuitEditor.toggleSim());
  await page.waitFor(() => !window.SilinxApp.findDoc('circ:bench.circ.json').circuitEditor.simulating(), [], { what: 'its Try it stopped' });
  await page.eval(() => document.querySelector('#toolbar .m-step[data-step=simulate]').click());
  await page.waitFor(() => window.SilinxApp.findDoc('circ:bench.circ.json').circuitEditor.simulating(), [], { what: 'the bench simulated', timeout: 60000 });
  // the Implementation tab (#8388: the Implement task's before): its page, its project row's items an FPGA's, disabled with the reason
  await page.implementation();
  assert.deepEqual(await page.eval(async () => (await import('/js/device-menu.js')).taskItems('impl').map(x => [x.label, !!x.disabled, x.title])),
    [['I/O Pin Planning', true, why], ['Program FPGA', true, why]]);
  assert.deepEqual(await warnings(page), []);
  // in Portuguese: the same steps, translated, the reason too
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor(() => document.querySelector('#toolbar .m-step[data-step=try]')?.textContent === 'Experimentar', [], { what: 'the toolbar in Portuguese' });
    assert.deepEqual((await tasks(page)).map(t => t[0]), ['edit', 'sim', 'impl', 'collab']);
    const pt = await steps(page);
    assert.deepEqual(pt.map(s => [s[0], s[2]]), [['check', true], ['simulate', false], ['implement', true], ['try', false], ['program', true]]);
    assert.deepEqual([pt[1][1], pt[3][1], pt[2][3], pt[4][3]], ['Simular', 'Experimentar',
      'Coloque uma FPGA na bancada para a implementar ou programar', 'Coloque uma FPGA na bancada para a implementar ou programar']);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
});
