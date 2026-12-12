// UI: the main toolbar's buttons (#5114, web/js/menus.js setupToolbar): no New ASM State Diagram; Try it (Emulate Behavioral
// Model before #8051 phase 5b, the top module's Board Emulator) disabled with no project, there in a project with no device
// (its bench's circuit tried, #8129); the Silinx interface's buttons and its design flow's steps as they were, its Try it step
// (its key try since #8051) the device's Try it.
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

uiTest('#5114 the toolbar: no New ASM State Diagram, Try it (Emulate Behavioral Model before #8051) off with no project; the Silinx toolbar unchanged', E, async (page) => {
  assert.equal(await page.eval(() => document.querySelector('#toolbar .tb-btn[data-cmd=asm]')), null, 'no New ASM State Diagram button');
  // (no project: disabled)
  assert.deepEqual(await emulate(page), { title: 'Try it', disabled: true, hidden: false });
  await makeProject(env, { name: 'TbEmu', template: 'blinky-fpga' });
  await page.openProject('TbEmu');
  await page.waitFor(() => window.SilinxApp.S.project?.top && !document.querySelector('#toolbar .tb-btn[data-cmd=board]').disabled, [], { what: 'Try it on with a top module' });
  // (the Silinx interface: its buttons and its design flow's steps as they were, the emulator's its Emulate step)
  assert.deepEqual(await buttons(page), ['newProject', 'open', 'closeProject', 'share', 'print', 'undo', 'redo', 'cut', 'copy', 'paste', 'find']);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#toolbar .m-step')].filter(b => !b.hidden).map(b => b.dataset.step)), ['check', 'simulate', 'implement', 'try', 'program']);
});

uiTest('#5114 #8129 a project with no device: its Try it there (the bench\'s circuit), no Implement nor Configure Target Device button', E, async (page) => {
  await makeProject(env, { name: 'TbEmuDrawn', kind: 'design' });
  await page.openProject('TbEmuDrawn');
  await page.waitFor(() => document.documentElement.dataset.projectKind === 'design', [], { what: 'the design project open' });
  assert.equal((await emulate(page)).hidden, false);   // (Try it always there, #8129: the bench's circuit tried)
  assert.ok(!(await buttons(page)).some(c => ['board', 'run', 'impact'].includes(c)));
});

uiTest('#8051 the toolbar\'s Try it and the flow\'s Try it step: the device\'s Try it, on its board in the System Emulator; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TbTry', template: 'blinky-fpga' });
  await page.openProject('TbTry');
  await page.waitFor(() => window.SilinxApp.S.project?.top && !document.querySelector('#toolbar .m-step[data-step=try]').disabled, [], { what: 'Try it on with a top module' });
  const step = () => page.eval(() => { const b = document.querySelector('#toolbar .m-step[data-step=try]'); return { label: b.textContent, title: b.title }; });
  assert.deepEqual(await step(), { label: 'Try it', title: 'Try it: the design on its board' });
  await page.eval(() => document.querySelector('#toolbar .m-step[data-step=try]').click());   // (the steps shown in the Tasks interface)
  await page.waitFor(() => /^sysemu:/.test(window.Silinx.active?.id ?? ''), [], { what: 'its Try it', timeout: 120000 });
  assert.equal(await page.eval(() => window.Silinx.active.title), 'Try it (top)');
  await page.waitConsole(/^Try it: top on its board$/m);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'no warnings');
  await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active));
  // (the toolbar's button: the same)
  await page.eval(() => document.querySelector('#toolbar .tb-btn[data-cmd=board]').click());   // (hidden in the Silinx interface: its step's)
  await page.waitFor(() => /^sysemu:/.test(window.Silinx.active?.id ?? ''), [], { what: 'its Try it again', timeout: 120000 });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#toolbar .m-step[data-step=try]').textContent === 'Experimentar', [], { what: 'its label in Portuguese' });
  assert.deepEqual(await step(), { label: 'Experimentar', title: 'Experimentar: o projeto na sua placa' });
  assert.equal(await page.eval(() => document.querySelector('#toolbar .tb-btn[data-cmd=board]').title), 'Experimentar');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
});
