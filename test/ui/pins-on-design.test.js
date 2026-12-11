// UI (#8085): I/O Pin Planning opens on the Design page from every way in, whatever page it is opened from: the Design
// pane's constraints row (#8069), Implement's tree, Emulate's tree and its device's [I/O Pins] tag, the pins asked for
// before Try it ("Pins not set"), a constraints file opened as text; a multi-device project's FPGA node's from
// Implement's tree. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'module top(input sw, output led);\n  assign led = sw;\nendmodule\n';
const UCF = 'NET "sw" LOC = "P11";\nNET "led" LOC = "M5";\n';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
async function noWarnings(page) {
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}
async function tasksInterface(page) {
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.booted({ startup: true });
}
const toTask = async (page, t) => {
  await page.click(`#task-switch .task-btn[data-task="${t}"]`);
  await page.waitFor((x) => document.documentElement.dataset.task === x, [t], { what: t });
};
// the document `id` in front, drawn: the page shown, whether its tab is in sight
const opened = (page, id) => page.waitFor((x) => {
  const d = window.Silinx.active;
  if (d?.id !== x || !(d.pinPlanner || x.startsWith('file:'))) return null;
  return { task: document.documentElement.dataset.task, tab: !!d.tab.getClientRects().length };
}, [id], { what: `${id} in front` });
const closeFront = (page) => page.eval(async () => { const a = await import('/js/app.js'); await a.closeDoc(window.Silinx.active); });
const ON_DESIGN = { task: 'edit', tab: true };

uiTest('#8085 I/O Pin Planning opens on the Design page from the Design pane, Implement, Emulate, the pins asked for before Try it, and its file as text', E, async (page) => {
  await makeProject(env, { name: 'PinsDesign', top: 'top', board: 'basys2', constraints: 'basys2/constraints/top.ucf', files: { 'basys2/src/top.v': TOP, 'basys2/constraints/top.ucf': UCF } });
  await page.setViewport(1680, 1050);
  await tasksInterface(page);
  await page.openProject('PinsDesign');
  // the Design pane's constraints row
  await page.treeRow('#hier', 'top.ucf', { dbl: true, exact: true });
  assert.deepEqual(await opened(page, 'pins'), ON_DESIGN, 'the Design pane');
  await closeFront(page);
  // Implement's tree: its row kept, I/O Pin Planning on the Design page, brought forward
  await toTask(page, 'impl');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent === 'I/O Pin Planning' && e.getClientRects().length), [], { what: 'Implement\'s processes' });
  await page.treeRow('#procs', 'I/O Pin Planning', { dbl: true, exact: true });
  assert.deepEqual(await opened(page, 'pins'), ON_DESIGN, 'Implement\'s tree');
  await closeFront(page);
  // Emulate's tree, and its device's [I/O Pins] tag (until #8051 retires Emulate)
  await toTask(page, 'emu');
  await page.waitFor(() => !!document.querySelector('#task-emu-panel .row-tag[data-tag=pins]') && document.querySelectorAll('#task-emu-panel .task-emu-tree li').length, [], { what: 'Emulate\'s processes' });
  await page.eval(() => [...document.querySelectorAll('#task-emu-panel .task-emu-tree .row')].find((x) => x.querySelector('.lbl').textContent === 'I/O Pin Planning')
    .dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  assert.deepEqual(await opened(page, 'pins'), ON_DESIGN, 'Emulate\'s tree');
  await closeFront(page);
  await toTask(page, 'emu');
  await page.click('#task-emu-panel .row-tag[data-tag=pins]');
  assert.deepEqual(await opened(page, 'pins'), ON_DESIGN, 'the [I/O Pins] tag');
  await closeFront(page);
  // its constraints file opened as text, from Implement: on the Design page too
  await toTask(page, 'impl');
  await page.eval(() => window.SilinxApp.openFile('basys2/constraints/top.ucf'));
  assert.deepEqual(await opened(page, 'file:basys2/constraints/top.ucf'), ON_DESIGN, 'the file as text');
  await closeFront(page);
  // the pins asked for before Try it, from Implement: "Pins not set", its I/O Pin Planning on the Design page
  await page.eval(async () => { const S = window.SilinxApp.S; await (await import('/js/api.js')).api.writeFile(S.project.name, 'basys2/constraints/top.ucf', '# no pins yet\n'); });
  await page.eval(() => window.SilinxApp.reloadProject());
  await toTask(page, 'impl');
  await page.eval(() => { import('/js/device-try.js').then((m) => m.deviceTryItem(null).action()); });   // (not awaited: it waits on the dialog)
  await page.waitDialog('Pins not set');
  await page.dialogButton('I/O Pin Planning');
  await page.waitNoDialog();
  assert.deepEqual(await opened(page, 'pins'), ON_DESIGN, 'the pins asked for before Try it');
  assert.equal(await page.eval(() => !!window.SilinxApp.findDoc('emulator')), false, 'nothing tried');
  await noWarnings(page);
});

uiTest('#8085 a multi-device project\'s FPGA node\'s I/O Pin Planning from Implement\'s tree opens on the Design page', E, async (page) => {
  await makeProject(env, { name: 'PinsDesignNode', template: 'i2c-avr' });
  await page.setViewport(1680, 1050);
  await tasksInterface(page);
  await page.openProject('PinsDesignNode');
  await toTask(page, 'impl');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent === 'I/O Pin Planning' && e.getClientRects().length), [], { what: 'Implement\'s tree' });
  await page.treeRow('#procs', 'I/O Pin Planning', { dbl: true, exact: true });
  assert.deepEqual(await opened(page, 'pins:fpga'), ON_DESIGN);
  await noWarnings(page);
});
