// UI: the main toolbar's buttons (#5114, web/js/menus.js setupToolbar): no New ASM State Diagram; Emulate Behavioral
// Model (the top module's Board Emulator) disabled with no project, hidden in a design and simulation project; the
// Silinx interface's buttons and its design flow's steps as they were.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the toolbar's own buttons shown, in order (a project's live sharing adds one of its own)
const buttons = page => page.eval(() => [...document.querySelectorAll('#toolbar .tb-btn[data-cmd]')].filter(b => !b.hidden && getComputedStyle(b).display !== 'none').map(b => b.dataset.cmd));
const emulate = page => page.eval(() => { const b = document.querySelector('#toolbar .tb-btn[data-cmd=board]'); return b && { title: b.title, disabled: b.disabled, hidden: b.hidden }; });

uiTest('#5114 the toolbar: no New ASM State Diagram, Emulate Behavioral Model off with no project; the Silinx toolbar unchanged', E, async (page) => {
  assert.equal(await page.eval(() => document.querySelector('#toolbar .tb-btn[data-cmd=asm]')), null, 'no New ASM State Diagram button');
  // (no project: disabled)
  assert.deepEqual(await emulate(page), { title: 'Emulate Behavioral Model', disabled: true, hidden: false });
  await makeProject(env, { name: 'TbEmu', template: 'blinky-fpga' });
  await page.openProject('TbEmu');
  await page.waitFor(() => window.SilinxApp.S.project?.top && !document.querySelector('#toolbar .tb-btn[data-cmd=board]').disabled, [], { what: 'Emulate on with a top module' });
  // (the Silinx interface: its buttons and its design flow's steps as they were, the emulator's its Emulate step)
  assert.deepEqual(await buttons(page), ['newProject', 'open', 'closeProject', 'share', 'print', 'undo', 'redo', 'cut', 'copy', 'paste', 'find']);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#toolbar .m-step')].filter(b => !b.hidden).map(b => b.dataset.step)), ['check', 'simulate', 'implement', 'emulate', 'program']);
});

uiTest('#5114 a design and simulation project: no Emulate button (no board), as Implement and Configure Target Device', E, async (page) => {
  await makeProject(env, { name: 'TbEmuDrawn', kind: 'design' });
  await page.openProject('TbEmuDrawn');
  await page.waitFor(() => document.documentElement.dataset.projectKind === 'design', [], { what: 'the design project open' });
  assert.equal((await emulate(page)).hidden, true);
  assert.ok(!(await buttons(page)).some(c => ['board', 'run', 'impact'].includes(c)));
});
