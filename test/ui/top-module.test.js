// UI: synthesis, implementation and Try it work on the project's top module, whatever module the Design pane has
// selected, with no question (#8467, the maintainer's: #223 asked first, "<process> implements the top module '<top>',
// not the selected module '<sel>'.", OK or Cancel). The Implementation tab's tree and the device's row menu run the top,
// the tree's row naming it; the toolbar's Try it step too (hidden in the tasks layout, clicked in the DOM).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { onBench, stopBench } from './try-device.js';
import { rowItems, runRowItem } from './row-menu.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the toolbar's Try it step clicked (in the DOM: the tasks layout hides the steps, web/css/tasks.css)
const tryStep = (page) => page.eval(() => document.querySelector('#toolbar .m-step[data-step="try"]').click());
const noDialog = async (page) => {
  assert.deepEqual(page.dialogs, []);
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false, 'no question (#8467)');
};

uiTest('#8467 the processes on the top module: another module selected, the device\'s Try it, the toolbar\'s and the Implementation tab run the top, no question', E, async (page) => {
  await makeProject(env, { name: 'TopSel', template: 'traffic-fpga' });
  await page.openProject('TopSel');
  await page.treeRow('#hier', 'u_timer : timer', { exact: true });
  await page.waitFor(() => window.Silinx.sel?.module === 'timer');
  // the device's row menu: its Try it runs the top on the bench's drawing
  const dev = 'Basys2';   // (traffic-fpga's device, its row named by its board)
  assert.ok((await rowItems(page, '#hier', dev)).includes('Try it'), 'the device\'s Try it');
  await runRowItem(page, '#hier', dev, 'Try it');
  await onBench(page, { what: 'the top\'s Try it, on the bench\'s drawing (#8372)' });
  await noDialog(page);
  await stopBench(page);
  // the toolbar's Try it step, timer selected again (the row's menu selected the device's row): the same
  await page.treeRow('#hier', 'u_timer : timer', { exact: true });
  await page.waitFor(() => window.Silinx.sel?.module === 'timer');
  await tryStep(page);
  await onBench(page, { what: 'the toolbar\'s Try it, on the bench\'s drawing' });
  await noDialog(page);
  await stopBench(page);
  // the Implementation tab: its tree is the top's, its row named
  await page.implementation();
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'Generate Programming File'), [], { what: 'the implementation\'s processes' });
  assert.ok((await page.eval(() => [...document.querySelectorAll('#procs .lbl')].map((l) => l.textContent))).includes('top'), 'the top\'s row');
  await noDialog(page);
  assert.equal(await page.eval(() => window.Silinx.project.top), 'top');
  assert.doesNotMatch(await page.consoleText(), /not the selected module|WARNING|ERROR/);
});
